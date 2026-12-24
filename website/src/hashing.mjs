import { encode as base64urlencode, decode as base64urldecode } from 'base64url-universal';

// code hashing helpers

export function unicodeToBase64(text) {
  const utf8Bytes = new TextEncoder().encode(text);
  let binaryString = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < utf8Bytes.length; i += chunkSize) {
    const chunk = utf8Bytes.subarray(i, i + chunkSize);
    binaryString += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binaryString);
}

export function base64ToUnicode(base64String) {
  const utf8Bytes = new Uint8Array(
    atob(base64String)
      .split('')
      .map((char) => char.charCodeAt(0)),
  );
  const decodedText = new TextDecoder().decode(utf8Bytes);
  return decodedText;
}

/**
 * converts unicode text into a URL hash
 * @ignore
 * @param {string} code
 * @returns {string}
 */
export async function code2hash(code) {
  //console.log('original',code)
  // Compress the script and encode it with base64url
  const encoded = new TextEncoder().encode(code);
  //console.log('encoded',encoded);

  const cs = new CompressionStream('deflate');
  const writer = cs.writable.getWriter();
  writer.write(encoded);
  writer.close();
  const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  //console.log('compressed',compressed);

  const baseurled = base64urlencode(compressed);
  //console.log('baseurled',baseurled);

  return '~' + baseurled;

  //return encodeURIComponent(unicodeToBase64(code));
  //return '#' + encodeURIComponent(btoa(code));
}

/**
 * converts the URL hash into unicode text
 * @ignore
 * @param {string} hash
 * @returns {string}
 */
export async function hash2code(hash) {
  if (hash[0] === '~') {
    // Encoded using base64url and compressed
    const baseurled = hash.substring(1);
    //console.log('baseurled', baseurled);
    const compressed = base64urldecode(baseurled);
    //console.log('compressed', compressed);

    const cs = new DecompressionStream('deflate');
    const writer = cs.writable.getWriter();
    writer.write(compressed);
    writer.close();
    const encoded = await new Response(cs.readable).arrayBuffer();
    //console.log('encoded', encoded);

    const decoded = new TextDecoder().decode(encoded);
    //console.log('decoded', decoded);
    return decoded;
  }
  return base64ToUnicode(decodeURIComponent(hash));
  //return atob(decodeURIComponent(codeParam || ''));
}
