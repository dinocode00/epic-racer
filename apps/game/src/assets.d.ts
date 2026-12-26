/** Binary assets bundled into the script as a data: URI (Vite's `?inline`). */
declare module '*.glb?inline' {
  const dataUri: string;
  export default dataUri;
}
declare module '*.png?inline' {
  const dataUri: string;
  export default dataUri;
}
declare module '*.jpg?inline' {
  const dataUri: string;
  export default dataUri;
}
/** A file Vite copies next to the script; the import is its URL (Vite's `?url`). */
declare module '*.glb?url' {
  const url: string;
  export default url;
}
declare module '*.ktx2?url' {
  const url: string;
  export default url;
}
declare module '*.wasm?url' {
  const url: string;
  export default url;
}
declare module '*.js?url' {
  const url: string;
  export default url;
}
