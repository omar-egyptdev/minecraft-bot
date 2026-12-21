'use strict';

const UNSUPPORTED_CLAIMS = [
    /\bI(?:'m| am)\s+(?:walking|moving|running|jumping|mining|gathering|crafting|following|fighting|attacking|exploring|heading(?: out| to)?|going|travelling|traveling|approaching)\b/i,
    /\bI(?:'m| am)\s+(?:in|at|near|inside|outside)\b/i,
    /\bI\s+(?:walked|moved|ran|jumped|mined|gathered|crafted|followed|fought|attacked|found|discovered|reached|visited|collected|killed|saw|explored)\b/i,
    /\bI\s+(?:have|had)\s+(?:walked|moved|run|jumped|mined|gathered|crafted|followed|fought|attacked|found|discovered|reached|visited|collected|killed|seen|explored)\b/i,
    /\bI(?: can)? see\b/i,
    /\b(?:caves?|forests?|villages?|mountains?|deserts?|oceans?|rivers?|strongholds?|portals?|structures?|biomes?|scenery|landscapes?|views?)\b/i,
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
