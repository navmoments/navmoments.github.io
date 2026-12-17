// One stretch of a walk's footage as the page plays it: the frames from..to of the source video, every face Vision
// finds blurred (and the boxes of --boxes, for one it misses), written as an H.264 MP4 at --fps, one source frame per
// video frame, so frame n of the walk is at time (n - from) / fps. Also the stills the page shows without the video
// (--stills), and contact sheets with the blurred boxes outlined, to check the blurring by eye (--sheets). A source cut
// from a longer recording says where it begins: with --offset k, its first frame is frame k of the walk.
//
//   swiftc -O -swift-version 5 scripts/walk_video.swift -o .cache/walk_video
//   .cache/walk_video --in X.mp4 --from 155 --to 545 --fps 15 --width 960 --bitrate 2200000 --out public/video/a.mp4 \
//       [--offset 0] [--stills 180,246 --stills-dir DIR] [--sheets DIR] [--boxes boxes.json]
//
// boxes.json: [{"from": 300, "to": 320, "box": [x, y, w, h]}] in source px, origin top left.
import AVFoundation
import CoreImage
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

func arg(_ name: String) -> String? {
    let a = CommandLine.arguments
    guard let i = a.firstIndex(of: "--" + name), i + 1 < a.count else { return nil }
    return a[i + 1]
}
func need(_ name: String) -> String {
    guard let v = arg(name) else { FileHandle.standardError.write("walk_video: --\(name) is required\n".data(using: .utf8)!); exit(2) }
    return v
}

let input = URL(fileURLWithPath: need("in")), output = URL(fileURLWithPath: need("out"))
let from = Int(need("from"))!, to = Int(need("to"))!, offset = Int(arg("offset") ?? "0")!
let fps = Int32(arg("fps") ?? "15")!, outW = Int(arg("width") ?? "960")!
let bitrate = Int(arg("bitrate") ?? "2200000")!
let stills = Set((arg("stills") ?? "").split(separator: ",").compactMap { Int($0) })
let stillsDir = arg("stills-dir").map { URL(fileURLWithPath: $0) }
let sheetsDir = arg("sheets").map { URL(fileURLWithPath: $0) }

struct Manual: Decodable { let from: Int; let to: Int; let box: [Double] }
let manual: [Manual] = try arg("boxes").map { try JSONDecoder().decode([Manual].self, from: Data(contentsOf: URL(fileURLWithPath: $0))) } ?? []

let asset = AVURLAsset(url: input)
let track = try await asset.loadTracks(withMediaType: .video)[0]
let srcFps = Double(try await track.load(.nominalFrameRate))
let size = try await track.load(.naturalSize)
let W = Double(size.width), H = Double(size.height)
let outH = Int((Double(outW) * H / W / 2).rounded()) * 2
// the sizes below were set on 960-pixel-wide footage; a larger frame scales them
let big = W / 960

// every decoded frame of from..to, in order, with its index in the source
func frames(_ body: (Int, CVPixelBuffer) throws -> Void) throws {
    let reader = try AVAssetReader(asset: asset)
    // the range starts and ends on frame boundaries: one that starts mid-frame returns that frame too, stamped at the
    // range's start, as if it were the first one asked for
    let ts = CMTimeScale(srcFps.rounded())
    reader.timeRange = CMTimeRange(start: CMTime(value: CMTimeValue(from - offset), timescale: ts), end: CMTime(value: CMTimeValue(to + 1 - offset), timescale: ts))
    let out = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
    out.alwaysCopiesSampleData = false
    reader.add(out)
    reader.startReading()
    var seen = Set<Int>()
    while let sb = out.copyNextSampleBuffer() {
        let n = Int((CMSampleBufferGetPresentationTimeStamp(sb).seconds * srcFps).rounded()) + offset
        guard n >= from, n <= to, !seen.contains(n), let pb = CMSampleBufferGetImageBuffer(sb) else { continue }
        seen.insert(n)
        try body(n, pb)
    }
    if reader.status == .failed { throw reader.error! }
    if seen.count != to - from + 1 { throw NSError(domain: "walk_video", code: 1, userInfo: [NSLocalizedDescriptionKey: "decoded \(seen.count) of \(to - from + 1) frames"]) }
}

// pass 1: the heads of every frame, in source px with the origin top left: each face Vision finds, the head of each body
// whose pose it finds (from the face's joints, or above the neck when only the shoulders show, as from behind), and the
// top of each person it finds standing
func px(_ p: CGPoint) -> CGPoint { CGPoint(x: p.x * W, y: (1 - p.y) * H) }
func square(_ c: CGPoint, _ side: Double) -> CGRect { CGRect(x: c.x - side / 2, y: c.y - side / 2, width: side, height: side) }
var faces: [Int: [CGRect]] = [:]
try frames { n, pb in
    let face = VNDetectFaceRectanglesRequest(), pose = VNDetectHumanBodyPoseRequest(), human = VNDetectHumanRectanglesRequest()
    human.upperBodyOnly = false
    try VNImageRequestHandler(cvPixelBuffer: pb, options: [:]).perform([face, pose, human])
    var out: [CGRect] = (face.results ?? []).map { o in
        let b = o.boundingBox
        return CGRect(x: b.minX * W, y: (1 - b.maxY) * H, width: b.width * W, height: b.height * H)
    }
    for o in pose.results ?? [] {
        guard let all = try? o.recognizedPoints(.all) else { continue }
        let at = { (j: VNHumanBodyPoseObservation.JointName) -> CGPoint? in all[j].flatMap { $0.confidence > 0.3 ? px($0.location) : nil } }
        let head = [VNHumanBodyPoseObservation.JointName.nose, .leftEye, .rightEye, .leftEar, .rightEar].compactMap(at)
        let neck = at(.neck), ls = at(.leftShoulder), rs = at(.rightShoulder)
        let shoulders = (ls != nil && rs != nil) ? hypot(ls!.x - rs!.x, ls!.y - rs!.y) : 0
        if !head.isEmpty {
            let c = CGPoint(x: head.map(\.x).reduce(0, +) / Double(head.count), y: head.map(\.y).reduce(0, +) / Double(head.count))
            let spread = head.flatMap { a in head.map { b in hypot(a.x - b.x, a.y - b.y) } }.max() ?? 0
            out.append(square(c, min(max(spread * 2.2, shoulders * 0.8, 18 * big), 90 * big)))
        } else if let k = neck {
            let side = min(max(shoulders * 0.8, 18 * big), 90 * big)
            out.append(square(CGPoint(x: k.x, y: k.y - side * 0.6), side))
        }
    }
    for o in human.results ?? [] {
        let b = o.boundingBox, r = CGRect(x: b.minX * W, y: (1 - b.maxY) * H, width: b.width * W, height: b.height * H)
        guard r.height > 1.4 * r.width, r.height > 40 * big else { continue }
        let side = min(r.width * 0.6, r.height * 0.2)
        out.append(CGRect(x: r.midX - side / 2, y: r.minY, width: side, height: side * 1.2))
    }
    faces[n] = out
}
// a head blurred on the frame it was found on and the next and the one before (a person moves too far in a fifth of a
// second for more), so a frame Vision misses it on still hides it where it was
func boxes(_ n: Int) -> [CGRect] {
    var out: [CGRect] = []
    for k in (n - 1)...(n + 1) { out += faces[k] ?? [] }
    for m in manual where m.from <= n && n <= m.to { out.append(CGRect(x: m.box[0], y: m.box[1], width: m.box[2], height: m.box[3])) }
    return out.map { $0.insetBy(dx: -0.3 * $0.width, dy: -0.3 * $0.height) }
}
let found = faces.values.filter { !$0.isEmpty }.count
print("heads: found on \(found) of \(faces.count) frames, \(faces.values.map(\.count).reduce(0, +)) in all; \(manual.count) manual boxes")

let ctx = CIContext(options: [.workingColorSpace: CGColorSpace(name: CGColorSpace.sRGB)!])
func mask(_ rects: [CGRect]) -> CIImage {
    let cg = CGContext(data: nil, width: Int(W), height: Int(H), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceGray(),
                       bitmapInfo: CGImageAlphaInfo.none.rawValue)!
    cg.setFillColor(gray: 0, alpha: 1)
    cg.fill(CGRect(x: 0, y: 0, width: W, height: H))
    cg.setFillColor(gray: 1, alpha: 1)
    for r in rects { cg.fillEllipse(in: CGRect(x: r.minX, y: H - r.maxY, width: r.width, height: r.height)) }
    return CIImage(cgImage: cg.makeImage()!).applyingGaussianBlur(sigma: 3 * big).cropped(to: CGRect(x: 0, y: 0, width: W, height: H))
}
func blurred(_ pb: CVPixelBuffer, _ rects: [CGRect]) -> CIImage {
    let img = CIImage(cvPixelBuffer: pb)
    if rects.isEmpty { return img }
    let soft = img.clampedToExtent().applyingGaussianBlur(sigma: 16 * big).cropped(to: img.extent)
    return soft.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: img, kCIInputMaskImageKey: mask(rects)])
}
func writePNG(_ img: CIImage, _ url: URL) {
    let cg = ctx.createCGImage(img, from: img.extent)!
    let dst = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(dst, cg, nil)
    CGImageDestinationFinalize(dst)
}

// pass 2: the video, the stills, the sheets
try? FileManager.default.removeItem(at: output)
let writer = try AVAssetWriter(outputURL: output, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let vin = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: outW, AVVideoHeightKey: outH,
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: bitrate, AVVideoMaxKeyFrameIntervalKey: Int(fps)],
])
vin.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: vin, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: outW, kCVPixelBufferHeightKey as String: outH,
])
writer.add(vin)
writer.startWriting()
if writer.status == .failed { throw writer.error! }
writer.startSession(atSourceTime: .zero)
let scale = Double(outW) / W
if let d = stillsDir { try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true) }
if let d = sheetsDir { try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true) }

// a sheet: 4 x 4 frames, every third, 480 pixels wide, each blurred box outlined and the frame's number in its corner
let cols = 4, rows = 4, tw = 480, th = Int((480 * H / W).rounded()), every = 3, ts = 480 / W
var sheet: CGContext? = nil, onSheet = 0, sheetNo = 0
func flushSheet() {
    guard let s = sheet, let d = sheetsDir else { return }
    writePNG(CIImage(cgImage: s.makeImage()!), d.appendingPathComponent(String(format: "sheet-%02d.png", sheetNo)))
    sheet = nil; onSheet = 0; sheetNo += 1
}

try frames { n, pb in
    let rects = boxes(n), img = blurred(pb, rects)
    while !vin.isReadyForMoreMediaData { usleep(2000) }
    var out: CVPixelBuffer?
    if let pool = adaptor.pixelBufferPool { CVPixelBufferPoolCreatePixelBuffer(nil, pool, &out) }
    else { CVPixelBufferCreate(nil, outW, outH, kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &out) }
    ctx.render(img.transformed(by: CGAffineTransform(scaleX: scale, y: scale)), to: out!)
    if !adaptor.append(out!, withPresentationTime: CMTime(value: CMTimeValue(n - from), timescale: fps)) {
        FileHandle.standardError.write("append failed at frame \(n): \(writer.status.rawValue) \(String(describing: writer.error))\n".data(using: .utf8)!)
        exit(1)
    }
    if stills.contains(n), let d = stillsDir { writePNG(img, d.appendingPathComponent(String(format: "%06d.png", n))) }
    if sheetsDir != nil, (n - from) % every == 0 {
        if sheet == nil {
            sheet = CGContext(data: nil, width: cols * tw, height: rows * th, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        }
        let s = sheet!, x = (onSheet % cols) * tw, y = (rows - 1 - onSheet / cols) * th
        s.draw(ctx.createCGImage(img, from: img.extent)!, in: CGRect(x: x, y: y, width: tw, height: th))
        s.setStrokeColor(red: 1, green: 0.1, blue: 0.1, alpha: 1)
        s.setLineWidth(1.5)
        for r in rects { s.stroke(CGRect(x: Double(x) + r.minX * ts, y: Double(y) + Double(th) - r.maxY * ts, width: r.width * ts, height: r.height * ts)) }
        s.setFillColor(red: 0, green: 0, blue: 0, alpha: 0.7)
        s.fill(CGRect(x: x, y: y + th - 22, width: 56, height: 22))
        let label = NSAttributedString(string: "\(n)", attributes: [
            NSAttributedString.Key(kCTFontAttributeName as String): CTFontCreateWithName("Menlo" as CFString, 14, nil),
            NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(red: 1, green: 1, blue: 1, alpha: 1)])
        s.textPosition = CGPoint(x: x + 6, y: y + th - 16)
        CTLineDraw(CTLineCreateWithAttributedString(label), s)
        onSheet += 1
        if onSheet == cols * rows { flushSheet() }
    }
}
flushSheet()
vin.markAsFinished()
await writer.finishWriting()
if writer.status != .completed { throw writer.error! }
let bytes = (try FileManager.default.attributesOfItem(atPath: output.path)[.size] as? Int) ?? 0
print("video: \(output.lastPathComponent), frames \(from)-\(to) (\(to - from + 1)) at \(fps) fps, \(outW)x\(outH), \(bytes / 1024) KB")
