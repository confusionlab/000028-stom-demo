"use client";

import fearData from "../fear.json";
import Player from "../components/Player";

export default function Home() {
  return <Player data={fearData} />;
}
