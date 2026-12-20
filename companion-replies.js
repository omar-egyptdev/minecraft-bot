'use strict';

const UNSUPPORTED_CLAIMS = [
    /\bI(?:'m| am)\s+(?:walking|moving|running|jumping|mining|gathering|crafting|following|fighting|attacking|exploring|heading out|travelling|traveling)\b/i,
    /\bI\s+(?:walked|moved|ran|jumped|mined|gathered|crafted|followed|fought|attacked|found|discovered|reached|visited|collected|killed|saw)\b/i,
    /\bI can see\b/i,
    /\b(?:a|the)\s+(?:cave|forest|village|mountain|desert|ocean|river|stronghold|portal|structure|biome)\b/i,
    /\b(?:my health|my hunger|my inventory|my coordinates|my position)\b/i
];

function validateCompanionReply(value, maxLength = 180) {
    if (typeof value !== 'string') return null;
    if (/[\r\n]/.test(value)) return null;
    const reply = value.replace(/\s+/g, ' ').trim();
    if (!reply || reply.length > maxLength || /(?:^|\s)\//.test(reply)) return null;
    if (UNSUPPORTED_CLAIMS.some(pattern => pattern.test(reply))) return null;
    return reply;
}

module.exports = { validateCompanionReply };
