/**
 * The few Node built-ins the tests use to read asset files (Vitest runs in
 * Node). Declared here rather than adding @types/node, which would leak
 * Node globals into the browser code's type checking.
 */
declare module 'node:fs' {
  export function readFileSync(path: string): Uint8Array;
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function existsSync(path: string): boolean;
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
}
declare module 'node:zlib' {
  export function inflateSync(data: Uint8Array): Uint8Array;
  export function deflateSync(data: Uint8Array): Uint8Array;
}
declare const process: { cwd(): string };
