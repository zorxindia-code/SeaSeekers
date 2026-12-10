import { AmenitySvg } from "@/lib/amenities";

type Amenity = { icon: string; title: string; text: string };

/**
 * What a service provides on board, in the first screen of its page beside the photos: a small tile for each, its icon
 * and its name (the longer text when the pointer rests on it). Nothing when the service has none.
 */
export default function ServiceAmenities({ amenities }: { amenities: Amenity[] }) {
  if (!amenities.length) return null;
  return (
    <div className="mt-5 border-t border-(--rule) pt-5">
      <p id="on-board" className="kicker text-(--accent)">
        Included on board
      </p>
      <ul aria-labelledby="on-board" className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
        {amenities.map((a, i) => (
          <li
            key={`${a.title}-${i}`}
            title={a.text || undefined}
            className="flex items-center gap-2.5 rounded-[0.9rem] border border-(--rule) bg-white/60 p-2.5"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-[0.6rem] bg-navy-deep text-white">
              <AmenitySvg icon={a.icon} className="size-5" />
            </span>
            <span className="min-w-0 text-[0.875rem] font-medium leading-snug">{a.title}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
