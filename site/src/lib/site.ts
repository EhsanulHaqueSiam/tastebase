export const ORIGIN = "https://tastebase.design";
export const REPO = "https://github.com/EhsanulHaqueSiam/tastebase";
export const AUTHOR = { name: "Ehsanul Haque Siam", url: "https://github.com/EhsanulHaqueSiam" };

export const canonicalPath = (path: string) => path.replace(/\.html$/, "").replace(/\/index$/, "/").replace(/(.)\/+$/, "$1") || "/";

export const ogImagePath = (path: string) => `/og${path === "/" ? "/index" : path}.jpg`;
export const markdownPath = (path: string) => (path === "/" ? "/index.md" : `${path}.md`);
