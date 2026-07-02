// 生成确定性扩展 key（公钥）与对应扩展 ID。
// 未打包扩展只需 manifest.key（公钥）即可固定 ID；私钥仅打 .crx 时才需要，这里不保留。
import { generateKeyPairSync, createHash } from 'node:crypto'

const { publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'der' },
})

const b64 = publicKey.toString('base64')
const hash = createHash('sha256').update(publicKey).digest()
let id = ''
for (let i = 0; i < 16; i++) {
  id += String.fromCharCode(97 + (hash[i] >> 4))
  id += String.fromCharCode(97 + (hash[i] & 0xf))
}

console.log('KEY=' + b64)
console.log('ID=' + id)
