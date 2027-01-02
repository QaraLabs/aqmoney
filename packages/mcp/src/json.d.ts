// Node 22.18+ implements Stage 3 JSON.rawJSON; TypeScript 7.0's ESNext lib does not declare it yet.
interface JSON {
  rawJSON(text: string): { readonly rawJSON: string };
}
