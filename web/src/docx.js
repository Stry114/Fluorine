/*
 * Client-side document text extraction: TXT/Markdown, DOCX and PDF.
 * DOCX is a ZIP container; only word/document.xml is read. Inflating uses the
 * browser's built-in DecompressionStream, so no third-party code is needed.
 * PDF uses vendored pdf.js (classic builds loaded as scripts, fake-worker mode
 * so no Worker / network is required and file:// works).
 */
(function (global) {
  'use strict';

  const Fluorine = global.Fluorine || (global.Fluorine = {});

  function findEndOfCentralDirectory(bytes) {
    const minimum = Math.max(0, bytes.length - 65557);
    for (let offset = bytes.length - 22; offset >= minimum; offset -= 1) {
      if (
        bytes[offset] === 0x50 &&
        bytes[offset + 1] === 0x4b &&
        bytes[offset + 2] === 0x05 &&
        bytes[offset + 3] === 0x06
      ) {
        return offset;
      }
    }
    return -1;
  }

  function u16(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
  }

  function u32(bytes, offset) {
    return (
      (bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>>
      0
    );
  }

  function decodeName(bytes) {
    try {
      return new TextDecoder('utf-8').decode(bytes);
    } catch (error) {
      return Array.from(bytes).map(function (b) { return String.fromCharCode(b); }).join('');
    }
  }

  function findZipEntry(bytes, wantedName) {
    const eocd = findEndOfCentralDirectory(bytes);
    if (eocd < 0) return null;
    const entryCount = u16(bytes, eocd + 10);
    const centralOffset = u32(bytes, eocd + 16);
    let cursor = centralOffset;
    for (let index = 0; index < entryCount; index += 1) {
      if (
        cursor + 46 > bytes.length ||
        bytes[cursor] !== 0x50 ||
        bytes[cursor + 1] !== 0x4b ||
        bytes[cursor + 2] !== 0x01 ||
        bytes[cursor + 3] !== 0x02
      ) {
        return null;
      }
      const method = u16(bytes, cursor + 10);
      const compressedSize = u32(bytes, cursor + 20);
      const nameLength = u16(bytes, cursor + 28);
      const extraLength = u16(bytes, cursor + 30);
      const commentLength = u16(bytes, cursor + 32);
      const localHeaderOffset = u32(bytes, cursor + 42);
      const name = decodeName(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
      if (name === wantedName) {
        if (localHeaderOffset + 30 > bytes.length) return null;
        if (
          bytes[localHeaderOffset] !== 0x50 ||
          bytes[localHeaderOffset + 1] !== 0x4b ||
          bytes[localHeaderOffset + 2] !== 0x03 ||
          bytes[localHeaderOffset + 3] !== 0x04
        ) {
          return null;
        }
        const localNameLength = u16(bytes, localHeaderOffset + 26);
        const localExtraLength = u16(bytes, localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
        return {
          method: method,
          compressed: bytes.subarray(dataStart, dataStart + compressedSize),
        };
      }
      cursor += 46 + nameLength + extraLength + commentLength;
    }
    return null;
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('此浏览器不支持 DOCX 解压（需要 DecompressionStream）。可改用 TXT 或 Markdown。');
    }
    let stream;
    try {
      stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    } catch (error) {
      throw new Error('此浏览器不支持 DOCX 解压（deflate-raw）。可改用 TXT 或 Markdown。');
    }
    const response = new Response(stream);
    const buffer = await response.arrayBuffer();
    return new Uint8Array(buffer);
  }

  function decodeXmlEntities(value) {
    return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, function (match, entity) {
      switch (entity) {
        case 'amp': return '&';
        case 'lt': return '<';
        case 'gt': return '>';
        case 'quot': return '"';
        case 'apos': return "'";
        default:
          if (entity[0] === '#') {
            const codePoint = entity[1] === 'x' || entity[1] === 'X'
              ? parseInt(entity.slice(2), 16)
              : parseInt(entity.slice(1), 10);
            if (Number.isFinite(codePoint)) {
              try {
                return String.fromCodePoint(codePoint);
              } catch (error) {
                return match;
              }
            }
          }
          return match;
      }
    });
  }

  function localName(name) {
    const pieces = name.split(':');
    return pieces[pieces.length - 1];
  }

  function extractTextFromDocumentXML(xml) {
    const paragraphs = [];
    let currentParagraph = '';
    let insideText = false;
    let cursor = 0;

    while (cursor < xml.length) {
      const open = xml.indexOf('<', cursor);
      if (open < 0) {
        if (insideText) currentParagraph += decodeXmlEntities(xml.slice(cursor));
        break;
      }
      if (open > cursor && insideText) {
        currentParagraph += decodeXmlEntities(xml.slice(cursor, open));
      }

      if (xml.startsWith('<!--', open)) {
        const end = xml.indexOf('-->', open + 4);
        cursor = end < 0 ? xml.length : end + 3;
        continue;
      }
      if (xml.startsWith('<![CDATA[', open)) {
        const end = xml.indexOf(']]>', open + 9);
        if (end < 0) break;
        if (insideText) currentParagraph += xml.slice(open + 9, end);
        cursor = end + 3;
        continue;
      }

      // Find the closing '>' while respecting quoted attribute values.
      let close = open + 1;
      let quote = null;
      while (close < xml.length) {
        const character = xml[close];
        if (quote) {
          if (character === quote) quote = null;
        } else if (character === '"' || character === "'") {
          quote = character;
        } else if (character === '>') {
          break;
        }
        close += 1;
      }
      if (close >= xml.length) break;
      const tagText = xml.slice(open + 1, close);
      cursor = close + 1;

      if (tagText[0] === '?' || tagText[0] === '!') continue;
      const closing = tagText[0] === '/';
      const selfClosing = tagText.endsWith('/');
      const body = closing ? tagText.slice(1) : tagText;
      const match = body.match(/^\s*([^\s/>]+)/);
      if (!match) continue;
      const name = localName(match[1]);

      if (name === 'p') {
        if (!closing) {
          currentParagraph = '';
        } else {
          paragraphs.push(currentParagraph);
          currentParagraph = '';
        }
      } else if (name === 't') {
        if (!closing) {
          insideText = !selfClosing;
        } else {
          insideText = false;
        }
      } else if (!closing) {
        if (name === 'tab') {
          currentParagraph += '\t';
        } else if (name === 'br' || name === 'cr') {
          currentParagraph += '\n';
        }
      }
    }

    if (currentParagraph.length) paragraphs.push(currentParagraph);
    return paragraphs.join('\n').trim();
  }

  async function extractDOCXText(bytes) {
    const entry = findZipEntry(bytes, 'word/document.xml');
    if (!entry) {
      throw new Error('无法从 DOCX 文件中读取正文。请确认文件没有损坏或加密。');
    }
    let xmlBytes;
    if (entry.method === 0) {
      xmlBytes = entry.compressed;
    } else if (entry.method === 8) {
      xmlBytes = await inflateRaw(entry.compressed);
    } else {
      throw new Error('DOCX 使用了不支持的压缩方式。');
    }
    const xml = new TextDecoder('utf-8').decode(xmlBytes);
    return extractTextFromDocumentXML(xml);
  }

  function decodeTextData(bytes) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (error) {
      // Try UTF-16 before falling back to GB18030.
    }
    try {
      if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(bytes);
      }
      if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(bytes);
      }
    } catch (error) {
      // Keep trying other encodings.
    }
    for (const encoding of ['gb18030', 'utf-16le']) {
      try {
        return new TextDecoder(encoding, { fatal: true }).decode(bytes);
      } catch (error) {
        // Unsupported or not this encoding.
      }
    }
    return new TextDecoder('utf-8').decode(bytes);
  }

  async function extractTextFromFile(file) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const lower = (file.name || '').toLowerCase();
    if (lower.endsWith('.docx')) {
      return extractDOCXText(bytes);
    }
    if (lower.endsWith('.pdf') || isPDF(bytes)) {
      return extractPDFText(bytes);
    }
    return decodeTextData(bytes);
  }

  function isPDF(bytes) {
    return bytes.length >= 5 &&
      bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 &&
      bytes[3] === 0x46 && bytes[4] === 0x2d;
  }

  async function extractPDFText(bytes) {
    const pdfjs = global.pdfjsLib;
    if (!pdfjs) {
      throw new Error('PDF 组件未加载（vendor/pdf.min.js）。');
    }
    // Copy: pdf.js may transfer/detach the supplied buffer.
    const pdf = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    const lines = [];
    try {
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
        const page = await pdf.getPage(pageNum);
        const content = await page.getTextContent();
        let line = '';
        for (const item of content.items) {
          if (typeof item.str !== 'string') continue;
          line += item.str;
          if (item.hasEOL) {
            lines.push(line);
            line = '';
          }
        }
        if (line) lines.push(line);
        lines.push('');
      }
    } finally {
      await pdf.destroy();
    }
    const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) {
      throw new Error('该 PDF 没有可提取的文字（可能是扫描件/图片型 PDF）。');
    }
    return text;
  }

  Fluorine.DocumentTextExtractor = {
    extractTextFromFile: extractTextFromFile,
    extractDOCXText: extractDOCXText,
    extractPDFText: extractPDFText,
    extractTextFromDocumentXML: extractTextFromDocumentXML,
    decodeTextData: decodeTextData,
  };
})(typeof window !== 'undefined' ? window : globalThis);
