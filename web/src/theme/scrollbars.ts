/**
 * How wide the room for a thin scrollbar is here (0 where they float over the content, as on
 * phones); the app sets it as `--bar`. The scrolling panels always keep that room free
 * (`scrollbar-gutter: stable`) and take it off their padding, so a list growing past its panel never
 * squeezes what is in it.
 */
export function scrollbarRoom(): number {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:absolute;visibility:hidden;width:60px;height:60px;overflow:auto;scrollbar-width:thin;scrollbar-gutter:stable";
  document.body.append(probe);
  const room = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return room;
}
