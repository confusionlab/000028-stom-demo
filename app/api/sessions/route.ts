import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export const dynamic = "force-static";

export async function GET() {
  try {
    const sessionsDir = path.join(process.cwd(), "public", "sessions");

    // If directory doesn't exist, return empty list
    if (!fs.existsSync(sessionsDir)) {
      return NextResponse.json({ templates: [] });
    }

    const entries = fs.readdirSync(sessionsDir, { withFileTypes: true });
    const jsonFiles = entries
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(".json"))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));

    const templates = jsonFiles.map((filename) => {
      try {
        const filePath = path.join(sessionsDir, filename);
        const raw = fs.readFileSync(filePath, "utf-8");
        const data = JSON.parse(raw);
        const id = filename.replace(/\.json$/i, "");
        return {
          id,
          filename,
          name: data?.metadata?.title || id,
          description: data?.metadata?.description || "",
          created: data?.metadata?.created || null,
        };
      } catch {
        const id = filename.replace(/\.json$/i, "");
        return { id, filename, name: id, description: "", created: null };
      }
    });

    return NextResponse.json({ templates });
  } catch (error) {
    return NextResponse.json({ templates: [], error: "Failed to read sessions" }, { status: 500 });
  }
}


