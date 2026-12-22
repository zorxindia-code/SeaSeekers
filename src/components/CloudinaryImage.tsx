"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";
import cloudinaryLoader from "@/lib/cloudinaryLoader";

/**
 * A picture that Cloudinary sizes itself, instead of Next.js reading it back and writing it again
 * (src/lib/cloudinaryLoader.ts says why). next/image takes that as a function, and a function cannot be handed from a
 * page, which is made on the server, to a picture, which runs in the browser — so it is given here, in the browser's own
 * company. Everything else is next/image's: use it exactly as you would use <Image>.
 *
 * While a picture is still on its way, the frame carries the same light the rest of the website shows when it waits
 * (globals.css: .shimmer). The picture itself is never hidden to do this — it is simply drawn over the light once it is
 * there — so a browser that never runs our code still shows it. next/image tells us when it has arrived, through
 * onLoad, and says so as well for one that was in the browser's store before the page came to life. Do not add a ref of
 * your own here: next/image keeps one of the picture to do that, and a second one leaves it without.
 */
export default function CloudinaryImage({ alt, onLoad, onError, ...rest }: ImageProps) {
  const [waiting, setWaiting] = useState(true);
  const arrived = () => setWaiting(false);
  return (
    <>
      {/* only for a picture that fills its frame: it is the frame this lies in */}
      {waiting && rest.fill && <span aria-hidden className="shimmer shimmer-fill" />}
      <Image
        {...rest}
        alt={alt}
        loader={cloudinaryLoader}
        onLoad={(e) => {
          arrived();
          onLoad?.(e);
        }}
        onError={(e) => {
          arrived();
          onError?.(e);
        }}
      />
    </>
  );
}
