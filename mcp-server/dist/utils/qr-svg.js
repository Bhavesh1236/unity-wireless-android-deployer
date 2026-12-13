/**
 * Minimal, zero-dependency QR Code (Byte mode, EC Level M, Versions 1-6) SVG generator.
 * Produces a crisp data:image/svg+xml;base64,... URL suitable for strict CSP webviews.
 */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
        EXP[i] = x;
        LOG[x] = i;
        x <<= 1;
        if (x & 0x100)
            x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++)
        EXP[i] = EXP[i - 255];
})();
function gfMul(a, b) {
    if (a === 0 || b === 0)
        return 0;
    return EXP[LOG[a] + LOG[b]];
}
function rsGeneratorPoly(ecLen) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < ecLen; i++) {
        const next = new Uint8Array(poly.length + 1);
        const factor = EXP[i];
        for (let j = 0; j < poly.length; j++) {
            next[j] ^= poly[j];
            next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
    }
    return poly;
}
function rsEncode(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const res = new Uint8Array(data.length + ecLen);
    res.set(data);
    for (let i = 0; i < data.length; i++) {
        const coef = res[i];
        if (coef !== 0) {
            for (let j = 0; j < gen.length; j++) {
                res[i + j] ^= gfMul(gen[j], coef);
            }
        }
    }
    return res.slice(data.length);
}
const VERSIONS = {
    1: { size: 21, dataCodewords: 16, ecPerBlock: 10, blocks: 1, align: [] },
    2: { size: 25, dataCodewords: 28, ecPerBlock: 16, blocks: 1, align: [6, 18] },
    3: { size: 29, dataCodewords: 44, ecPerBlock: 26, blocks: 1, align: [6, 22] },
    4: { size: 33, dataCodewords: 64, ecPerBlock: 18, blocks: 2, align: [6, 26] },
    5: { size: 37, dataCodewords: 86, ecPerBlock: 24, blocks: 2, align: [6, 30] },
    6: { size: 41, dataCodewords: 108, ecPerBlock: 16, blocks: 4, align: [6, 34] },
};
function chooseVersion(byteLen) {
    for (let v = 1; v <= 6; v++) {
        const capBits = VERSIONS[v].dataCodewords * 8;
        const neededBits = 4 + 8 + byteLen * 8; // 4-bit mode + 8-bit length + data
        if (neededBits <= capBits)
            return v;
    }
    throw new Error(`QR payload too long (${byteLen} bytes) for V1-V6 encoder.`);
}
function buildCodewords(bytes, version) {
    const spec = VERSIONS[version];
    const bits = [];
    const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--)
            bits.push((val >> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (const b of bytes)
        pushBits(b, 8);
    const maxBits = spec.dataCodewords * 8;
    const termLen = Math.min(4, maxBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0)
        bits.push(0);
    const data = new Uint8Array(spec.dataCodewords);
    for (let i = 0; i < bits.length; i += 8) {
        let byte = 0;
        for (let j = 0; j < 8; j++)
            byte = (byte << 1) | bits[i + j];
        data[i / 8] = byte;
    }
    let padIdx = bits.length / 8;
    const pads = [0xec, 0x11];
    for (let p = 0; padIdx < spec.dataCodewords; padIdx++, p++) {
        data[padIdx] = pads[p % 2];
    }
    const blockSize = Math.floor(spec.dataCodewords / spec.blocks);
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < spec.blocks; b++) {
        const slice = data.slice(b * blockSize, (b + 1) * blockSize);
        dataBlocks.push(slice);
        ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
    }
    const out = [];
    for (let i = 0; i < blockSize; i++) {
        for (const blk of dataBlocks)
            out.push(blk[i]);
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
        for (const ec of ecBlocks)
            out.push(ec[i]);
    }
    return new Uint8Array(out);
}
function placeMatrix(codewords, version) {
    const spec = VERSIONS[version];
    const n = spec.size;
    const grid = Array.from({ length: n }, () => Array(n).fill(-1));
    const reserved = Array.from({ length: n }, () => Array(n).fill(false));
    const setMod = (r, c, val, res = true) => {
        if (r < 0 || r >= n || c < 0 || c >= n)
            return;
        grid[r][c] = val;
        if (res)
            reserved[r][c] = true;
    };
    const drawFinder = (r0, c0) => {
        for (let dr = -1; dr <= 7; dr++) {
            for (let dc = -1; dc <= 7; dc++) {
                const r = r0 + dr;
                const c = c0 + dc;
                if (r < 0 || r >= n || c < 0 || c >= n)
                    continue;
                const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
                const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
                const isCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
                setMod(r, c, inOuter && (isBorder || isCore) ? 1 : 0);
            }
        }
    };
    drawFinder(0, 0);
    drawFinder(0, n - 7);
    drawFinder(n - 7, 0);
    // Alignment patterns
    if (spec.align.length >= 2) {
        for (const ar of spec.align) {
            for (const ac of spec.align) {
                if (reserved[ar][ac])
                    continue;
                for (let dr = -2; dr <= 2; dr++) {
                    for (let dc = -2; dc <= 2; dc++) {
                        const onEdge = Math.abs(dr) === 2 || Math.abs(dc) === 2;
                        const isCenter = dr === 0 && dc === 0;
                        setMod(ar + dr, ac + dc, onEdge || isCenter ? 1 : 0);
                    }
                }
            }
        }
    }
    // Timing patterns
    for (let i = 8; i < n - 8; i++) {
        const bit = i % 2 === 0 ? 1 : 0;
        if (!reserved[6][i])
            setMod(6, i, bit);
        if (!reserved[i][6])
            setMod(i, 6, bit);
    }
    // Dark module & reserve format info areas
    setMod(n - 8, 8, 1);
    for (let i = 0; i < 9; i++) {
        if (!reserved[8][i])
            setMod(8, i, 0);
        if (!reserved[i][8])
            setMod(i, 8, 0);
    }
    for (let i = n - 8; i < n; i++) {
        if (!reserved[8][i])
            setMod(8, i, 0);
        if (!reserved[i][8])
            setMod(i, 8, 0);
    }
    // Place data bits (zigzag)
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let dir = -1;
    for (let col = n - 1; col > 0; col -= 2) {
        if (col === 6)
            col--;
        for (let step = 0; step < n; step++) {
            const r = dir === -1 ? n - 1 - step : step;
            for (const c of [col, col - 1]) {
                if (reserved[r][c])
                    continue;
                let bit = 0;
                if (bitIdx < totalBits) {
                    bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
                    bitIdx++;
                }
                // Apply mask 0: (r + c) % 2 === 0
                grid[r][c] = bit ^ ((r + c) % 2 === 0 ? 1 : 0);
            }
        }
        dir = -dir;
    }
    // Write Format Info for EC Level M (00) + Mask 0 (000) -> 15-bit BCH: 101010000010010
    const fmt = 0b101010000010010;
    for (let i = 0; i < 6; i++)
        setMod(8, i, (fmt >> (14 - i)) & 1);
    setMod(8, 7, (fmt >> 8) & 1);
    setMod(8, 8, (fmt >> 7) & 1);
    setMod(7, 8, (fmt >> 6) & 1);
    for (let i = 0; i < 6; i++)
        setMod(5 - i, 8, (fmt >> i) & 1);
    for (let i = 0; i < 7; i++)
        setMod(n - 1 - i, 8, (fmt >> (14 - i)) & 1);
    for (let i = 0; i < 8; i++)
        setMod(8, n - 8 + i, (fmt >> (7 - i)) & 1);
    return grid;
}
export function generateQrDataUrl(text) {
    const bytes = Buffer.from(text, 'utf8');
    const version = chooseVersion(bytes.length);
    const codewords = buildCodewords(bytes, version);
    const matrix = placeMatrix(codewords, version);
    const n = matrix.length;
    const quiet = 2;
    const full = n + quiet * 2;
    let paths = '';
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            if (matrix[r][c] === 1) {
                paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
            }
        }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges"><rect width="${full}" height="${full}" fill="#ffffff"/><path d="${paths}" fill="#000000"/></svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}
