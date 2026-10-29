/// <reference types="vite/client" />

declare module 'lamejs' {
  const lamejs: {
    Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => {
      encodeBuffer(samples: Int16Array): Int8Array
      flush(): Int8Array
    }
  }
  export default lamejs
}

declare module 'fflate' {
  export function zipSync(data: Record<string, Uint8Array>): Uint8Array
}
