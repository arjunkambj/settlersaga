import { getImageProps } from "next/image";

const COMMON = {
  alt: "",
  fetchPriority: "high",
  fill: true,
  loading: "eager",
  quality: 90,
} as const;

export function SceneBackdrop() {
  const tall = getImageProps({
    ...COMMON,
    sizes: "max(100vw, 47vh)",
    src: "/shared-assets/coastal-lagoon-tall.webp",
  }).props;
  const { srcSet: wideSrcSet, ...wide } = getImageProps({
    ...COMMON,
    sizes: "(max-aspect-ratio: 16/9) 178vh, 100vw",
    src: "/shared-assets/coastal-lagoon.webp",
  }).props;

  return (
    <div aria-hidden="true" className="scene-backdrop">
      <picture>
        <source media="(max-aspect-ratio: 2/3)" sizes={tall.sizes} srcSet={tall.srcSet} />
        <source sizes={wide.sizes} srcSet={wideSrcSet} />
        <img {...wide} alt="" className="scene-backdrop-art" />
      </picture>
    </div>
  );
}
