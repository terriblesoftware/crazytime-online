/** Short notes of the client's own (the server's refusals come with the model), shown by ui/Toasts. */
class Notices {
  #show: ((text: string) => void) | null = null;

  listen(show: (text: string) => void): () => void {
    this.#show = show;
    return () => (this.#show = null);
  }
  say(text: string): void {
    this.#show?.(text);
  }
}

export const notices = new Notices();
