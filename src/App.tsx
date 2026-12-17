import { useState } from "react";
import Nav from "./components/Nav";
import Landing from "./components/Landing";
import Questions from "./components/Questions";
import Lab, { type LabRequest } from "./components/lab/Lab";
import Leaderboard from "./components/Leaderboard";
import Results from "./components/Results";
import Cases from "./components/Cases";
import { Cite, Footer } from "./components/Closing";
import type { TaskId } from "./lib/types";
import { SUPP } from "./lib/data";

export default function App() {
  // a task picked anywhere on the page opens the walk player at it
  const [request, setRequest] = useState<LabRequest | null>(null);
  const tryTask = (task: TaskId) => setRequest({ task, nonce: Date.now() });
  const toLab = () => document.getElementById("lab")?.scrollIntoView({ behavior: "smooth" });
  return (
    <>
      <Nav />
      <main>
        <Landing onWalk={toLab} />
        <Questions onTry={tryTask} />
        <Lab request={request} />
        <Leaderboard />
        <Results />
        <Cases />
        {!SUPP && <Cite />}
      </main>
      <Footer />
    </>
  );
}
