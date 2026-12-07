import { readFileSync, writeFileSync } from "node:fs";

const path = "src/types/database.ts";
let s = readFileSync(path, "utf8");

s = s.replace(
  /Update: Partial<Database\["public"\]\["Tables"\]\["[a-z_]+"\]\["Insert"\]>;\r?\n(\s+)\};/g,
  (match, indent) =>
    match.replace(/\r?\n(\s+)\};/, `\n${indent}  Relationships: [];\n${indent}};`),
);

if (!s.includes("Views:")) {
  s = s.replace(
    "Functions: {",
    `Views: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
    Functions: {`,
  );
}

writeFileSync(path, s);
console.log("Relationships count", (s.match(/Relationships: \[\]/g) || []).length);
