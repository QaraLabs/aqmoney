/** Whether an event's target is an element, not the document or the window. */
export const isElement = (target: EventTarget | null): target is Element =>
  target !== null && "closest" in target;
