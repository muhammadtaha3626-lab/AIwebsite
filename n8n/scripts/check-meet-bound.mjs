import fs from "node:fs";

for (const p of [
  "n8n/workflows/09-google-meet-transcript.json",
  "n8n/workflows-bound/09-google-meet-transcript.json",
]) {
  const j = JSON.parse(fs.readFileSync(p, "utf8"));
  const g = j.nodes.find((n) => n.name === "Guard Not Configured").parameters
    .jsCode;
  const m = g.match(/GOOGLE_MEET_TRANSCRIPTS_BOUND = '[^']+'/);
  console.log(p, m ? m[0] : "MISSING");
}
