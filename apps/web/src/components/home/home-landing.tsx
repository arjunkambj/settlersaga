import Image, { type StaticImageData } from "next/image";

import hostHarborArt from "../../../public/home-assets/scenes/host-harbor.webp";
import joinVoyageArt from "../../../public/home-assets/scenes/join-voyage.webp";
import quickMatchArt from "../../../public/home-assets/scenes/quick-match.webp";

const WAYS_TO_PLAY: readonly { art: StaticImageData; copy: string; title: string }[] = [
  { art: hostHarborArt, copy: "Invite your friends", title: "Host a game" },
  { art: quickMatchArt, copy: "Play against bots now", title: "Quick match" },
  { art: joinVoyageArt, copy: "Got a code? Join in", title: "Join a game" },
];

export function HomeLanding() {
  return (
    <ul
      aria-label="Three ways to play"
      className="m-0 grid w-full list-none grid-cols-3 gap-3 self-start p-0"
    >
      {WAYS_TO_PLAY.map((way) => (
        <li className="home-way" key={way.title}>
          <Image
            alt=""
            className="object-cover"
            fill
            placeholder="blur"
            sizes="(min-width: 640px) 200px, 33vw"
            src={way.art}
          />
          <h2 className="game-title home-way-title">{way.title}</h2>
          <p className="home-way-copy">{way.copy}</p>
        </li>
      ))}
    </ul>
  );
}
