import { expect, it } from 'vitest';
import { readIdentityCsv, resolveIdentity, reviewKey } from './playerIdentity';
const row = { realName: '甲', phone: '0912345678', name: '藝名' };
it('核對本名及電話並要求改名裁定', () => {
  const profile = resolveIdentity([], row, 'stable');
  expect(resolveIdentity([profile], { ...row, phone: '+886 912-345-678' }, 'other')).toEqual(profile);
  expect(() => resolveIdentity([profile], { ...row, name: '新名' }, 'other')).toThrow('核對');
  expect(
    resolveIdentity([profile], { ...row, name: '新名' }, 'other', { id: 'stable', key: reviewKey([profile]) })
  ).toMatchObject({ id: 'stable', name: '新名' });
});
it('CSV 保留電話的前導零及引號內的逗號', () => {
  expect(readIdentityCsv('電話號碼,打師名,本名\r\n0912345678,"甲,乙",甲')).toEqual([{ ...row, name: '甲,乙' }]);
});

it('黑馬 CSV 依表頭取兩種名稱，缺欄或空白時指出錯誤', () => {
  const options = { requireCommonName: true };
  expect(readIdentityCsv('「常用」打師名,電話號碼,比賽名（含符號八個字以內）,本名\n 常用甲 ,0912345678,參賽甲,甲', options))
    .toEqual([{ ...row, name: '參賽甲', commonName: '常用甲' }]);
  expect(() => readIdentityCsv('本名,電話號碼,打師名\n甲,0912345678,參賽甲', options)).toThrow('常用打師名');
  expect(() => readIdentityCsv('本名,電話號碼,打師名,常用打師名\n甲,0912345678,參賽甲,  ', options)).toThrow('第 2 列：請填寫常用打師名');
});

it('既有選手可更新常用名，之後舊格式報名保留私人檔案中的常用名', () => {
  const original = { ...row, id: 'stable', commonName: '舊常用' };
  const updated = resolveIdentity([original], { ...row, commonName: '新常用' }, 'other');
  expect(updated).toEqual({ ...original, commonName: '新常用' });
  expect(resolveIdentity([updated], { ...row, name: '新比賽名' }, 'other',
    { id: updated.id, key: reviewKey([updated]) })).toMatchObject({ id: 'stable', commonName: '新常用' });
});
