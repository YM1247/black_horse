export function normalizeIdentity(row, { requireCommonName = false } = {}) {
  const realName = String(row.realName || '')
    .normalize('NFKC')
    .trim();
  const phone = String(row.phone || '')
    .normalize('NFKC')
    .replace(/[\s().-]/g, '')
    .replace(/^\+8860?/, '0');
  const name = String(row.name || '').trim();
  if (!realName || !name || !/^\+?\d{6,15}$/.test(phone)) throw new Error('請填寫本名、有效電話與打師名。');
  const commonName = String(row.commonName || '').trim();
  if (requireCommonName && !commonName) throw new Error('請填寫常用打師名。');
  return { realName, phone, name, ...(commonName ? { commonName } : {}) };
}

export const identityMatches = (profiles, row) =>
  profiles.filter((p) => p.realName === row.realName || p.phone === row.phone);
export const reviewKey = (profiles) =>
  JSON.stringify(
    [...profiles].sort((a, b) => a.id.localeCompare(b.id)).map((p) => [p.id, p.realName, p.phone, p.name, p.commonName])
  );

export function resolveIdentity(profiles, input, newId, decision) {
  const row = normalizeIdentity(input);
  const candidates = identityMatches(profiles, row);
  const exact = candidates.find((p) => p.phone === row.phone && p.realName === row.realName);
  if (decision && decision.key !== reviewKey(candidates))
    throw new Error('其他管理者已更新選手資料，請重新核對。');
  if (!candidates.length) return { id: newId, ...row };
  if (exact && exact.name === row.name) return { ...exact, ...row };
  if (decision?.key !== reviewKey(candidates)) throw new Error('核對資料有差異，請確認選手身分。');
  if (!decision.id && exact) throw new Error('相同本名及電話已建立選手。');
  if (decision.id && (!candidates.some((p) => p.id === decision.id) || (exact && decision.id !== exact.id)))
    throw new Error('請選擇符合的既有選手。');
  const previous = candidates.find(profile => profile.id === decision.id);
  return { ...previous, id: decision.id || newId, ...row, name: decision.name?.trim() || row.name };
}

export function normalizeEntryName(value) {
  const name = String(value || '').trim();
  if (!name) throw new Error('請填寫打師名。');
  return name;
}

export function readIdentityCsv(text, { includeLine = false, nameOnly = false, requireCommonName = false } = {}) {
  const rows = [];
  let line = 1, startLine = 1;
  const rowLines = [];
  let row = [],
    cell = '',
    quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"') {
      if (quoted && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' && !quoted) {
      row.push(cell.trim());
      rows.push(row);
      rowLines.push(startLine);
      startLine = line + 1;
      row = [];
      cell = '';
    } else cell += ch;
    if (ch === '\n') line++;
  }
  if (quoted) throw new Error('CSV 引號未成對。');
  row.push(cell.trim());
  rows.push(row);
  rowLines.push(startLine);
  rowLines.shift();
  const headers = rows.shift().map((s) => s.trim());
  const labels = nameOnly ? ['打師名'] : ['本名', '電話號碼', requireCommonName ? '比賽名' : '打師名'];
  if (requireCommonName) labels.push('常用打師名');
  const aliases = {
    比賽名: ['比賽名', '打師名', '比賽名（含符號八個字以內）'],
    常用打師名: ['常用打師名', '「常用」打師名']
  };
  const columns = labels.map(label => {
    const candidates = aliases[label] || [label];
    return candidates.map(header => headers.indexOf(header)).find(index => index >= 0);
  });
  if (columns.includes(undefined)) throw new Error(`CSV 表頭須包含${labels.join('、')}。`);
  return rows.flatMap((r, index) => {
    if (!r.some(s => s.trim())) return [];
    try {
      const identity = nameOnly ? { name: normalizeEntryName(r[columns[0]]) } : normalizeIdentity({
        realName: r[columns[0]], phone: r[columns[1]], name: r[columns[2]], commonName: r[columns[3]]
      }, { requireCommonName });
      return [includeLine ? { ...identity, csvLine: rowLines[index] } : identity];
    } catch (error) {
      throw new Error(`CSV 第 ${rowLines[index]} 列：${error.message}`);
    }
  });
}
