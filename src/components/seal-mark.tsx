/**
 * The "MP" wax seal: the site's monogram as one SVG, so it looks the same at any size and
 * doesn't depend on the display font loading. The letters are Cinzel ExtraBold outlines.
 * The favicon (`src/app/icon.svg`, `favicon.ico`, `apple-icon.png`) is drawn from the
 * same outlines, with bigger letters so they still read at 16px.
 *
 * Size it with classes (e.g. `h-12 w-12`). Decorative by default; pass `label` when the
 * seal stands alone and should be announced.
 */
export function SealMark({ className = "", label }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={`shrink-0 rounded-full shadow-[0_2px_4px_rgb(58_42_30/0.35)] ${className}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      dangerouslySetInnerHTML={{ __html: SEAL }}
    />
  );
}

// Static markup generated from the font (no user input), so innerHTML is safe here.
const SEAL = `<circle cx="50" cy="50" r="50" fill="#6a2620"/><circle cx="50" cy="50" r="43.75" fill="#7c2d25"/><circle cx="50" cy="50" r="41.65" fill="none" stroke="#f2ddba" stroke-opacity=".25" stroke-width="4.2"/><g transform="translate(22.584 61.966) scale(0.03419 -0.03419)" fill="#f2ddba"><path d="M792.4 714 800.4 591.6 488.4 91.2Q488.4 91.2 478 73.4Q467.7 55.6 457.7 29.7Q447.7 3.8 447.9 -22H438.7L391 73.1ZM93.9 73V0H-17.1V10Q-16.1 10 -8.6 10Q-1.1 10 -1.1 10Q25.9 10 46.9 26.5Q67.9 43 71.9 73ZM142.9 57Q142.9 56 142.9 55Q142.9 54 142.9 52Q142.9 36 154.4 22.5Q165.9 9 181.9 9H197.7V0H135.9V57ZM157.3 714H166.5L206.6 600.4L136.3 0H62.2ZM166.5 714 505.9 205.1 438.7 -22 138.7 436.5ZM801.4 714 899.5 0H712.2L662.8 412.3L792.4 714ZM867.9 73H889.7Q894.7 43 915.3 26.5Q935.9 10 962.7 10Q962.7 10 970.3 10Q977.9 10 978.7 10V0H867.9ZM705.6 57H712.6V0H650.8V9H666.6Q682.8 9 694.2 22.5Q705.6 36 705.6 52Q705.6 54 705.6 55Q705.6 56 705.6 57Z"/><path transform="translate(961 0)" d="M281.4 700H397.3Q490.3 700 546.7 674.2Q603.2 648.4 630.2 605.3Q657.2 562.2 659.6 508.6Q662 455.4 642.8 412Q623.6 368.7 589.2 339.7Q554.8 310.7 511.1 298.2Q467.5 285.7 420.2 293.1Q372.8 300.5 328.4 331V341Q328.4 341 339.4 341.7Q350.4 342.4 367.6 347.5Q384.9 352.6 403.9 364.1Q423 375.6 440 398.4Q457.1 421.2 466.1 457Q469.9 471.2 471.5 487.3Q473.1 503.4 472.1 517Q470.3 579.6 437.3 616.7Q404.3 653.9 345.1 653.9H291.4Q291.4 653.9 288.9 665.4Q286.4 677 283.9 688.5Q281.4 700 281.4 700ZM294.4 700V0H116.9V700ZM119.9 73V0H39.9V10Q41.5 10 46.8 10Q52.1 10 52.9 10Q78.9 10 97.4 28.5Q115.9 47 116.9 73ZM119.9 627H116.9Q116.9 653 97.9 671.5Q78.9 690 52.9 690Q52.1 690 47.3 690Q42.5 690 40.9 690L39.9 700H119.9ZM291.4 73H294.4Q295.4 47 313.9 28.5Q332.4 10 358.4 10Q360 10 365.3 10Q370.6 10 371.4 10V0H291.4Z"/></g>`;
