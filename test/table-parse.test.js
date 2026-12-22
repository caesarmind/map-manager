'use strict';

// გაშვება: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');

const tp = require('../src/table-parse');

test('Excel-იდან ჩასმული ტაბებიანი ტექსტი სათაურით', () => {
  const text = 'სახელი\tტელეფონი\tელფოსტა\tშენიშვნა\r\nდათო ავალიანი\t599 12 44 08\tdato@x.ge\tუხუცესი\r\nლელა სართანია\t+995 555 90 31 27\t\t\r\n';
  const { delimiter, rows } = tp.parse(text);
  assert.equal(delimiter, '\t');
  assert.equal(rows.length, 3);
  const { header, mapping } = tp.guessMapping(rows);
  assert.equal(header, true);
  assert.deepEqual(mapping, ['name', 'phone', 'email', 'notes']);
  const members = tp.toMembers(rows, mapping, header, []);
  assert.equal(members.length, 2);
  assert.deepEqual(members[0], { row: 2, name: 'დათო ავალიანი', phone: '599 12 44 08', email: 'dato@x.ge', notes: 'უხუცესი', active: true, status: 'ok' });
  assert.equal(members[1].phone, '555 90 31 27');
});

test('უსათაურო სია: სვეტები რიგით და შინაარსით ამოიცნობა', () => {
  const rows = tp.parse('ნინო კ.;nino@x.ge;591 64 25 19\nგიო ბ.;;577301862').rows;
  const { header, mapping } = tp.guessMapping(rows);
  assert.equal(header, false);
  assert.deepEqual(mapping, ['name', 'email', 'phone']);
  const members = tp.toMembers(rows, mapping, header, []);
  assert.equal(members[1].phone, '577 30 18 62');
  assert.equal(members[1].email, '');
});

test('CSV ბრჭყალებით და მძიმეებით', () => {
  const rows = tp.parse('"სართანია, ლელა","555 41 09 73","შენიშვნა, მძიმით"').rows;
  assert.deepEqual(rows[0], ['სართანია, ლელა', '555 41 09 73', 'შენიშვნა, მძიმით']);
});

test('დუბლიკატები და ცარიელი სახელები ინიშნება', () => {
  const rows = tp.parse('დათო ავალიანი\t1\nდათო ავალიანი\t2\n\t3\nნინო\t4').rows;
  const { mapping, header } = tp.guessMapping(rows);
  const members = tp.toMembers(rows, mapping, header, ['ნინო']);
  assert.deepEqual(
    members.map((m) => m.status),
    ['ok', 'duplicate', 'empty', 'exists']
  );
});

test('აქტიური სვეტი: „არა“ → არააქტიური', () => {
  const rows = tp.parse('სახელი\tსტატუსი\nა\tარა\nბ\tაქტიური\nგ\t').rows;
  const { mapping, header } = tp.guessMapping(rows);
  assert.deepEqual(mapping, ['name', 'active']);
  const members = tp.toMembers(rows, mapping, header, []);
  assert.deepEqual(
    members.map((m) => m.active),
    [false, true, true]
  );
});

test('ტელეფონზე ჩასმული სია: თითო სტრიქონი ერთი მაუწყებელია, ნომერი ტექსტში ამოიცნობა', () => {
  const list = (text, existing) => tp.parseList(text, existing).map((m) => [m.name, m.phone, m.email, m.notes, m.status]);
  assert.deepEqual(list('1. ნინო ბერიძე 599 12 34 56\n2) გელა კაპანაძე - +995 555 11 22 33\n\n• მაკა დოლიძე, 577123456, m@x.ge\nეკა ლომიძე (577 00 11 22)', ['მაკა დოლიძე']), [
    ['ნინო ბერიძე', '599 12 34 56', '', '', 'ok'],
    ['გელა კაპანაძე', '555 11 22 33', '', '', 'ok'],
    ['მაკა დოლიძე', '577 12 34 56', 'm@x.ge', '', 'exists'],
    ['ეკა ლომიძე', '577 00 11 22', '', '', 'ok'],
  ]);
  assert.deepEqual(list('ნინო\tბერიძე\t599123456\tმანქანა აქვს\n2\tგელა\tკაპანაძე\t'), [
    ['ნინო ბერიძე', '599 12 34 56', '', 'მანქანა აქვს', 'ok'],
    ['გელა კაპანაძე', '', '', '', 'ok'],
  ]);
  assert.deepEqual(list('№\tსახელი\tგვარი\tტელეფონი\n1\tნინო\tბერიძე\t599123456\n2\t\t\t'), [['ნინო ბერიძე', '599 12 34 56', '', '', 'ok']]);
  assert.deepEqual(list('599123456\nნინო\nნინო'), [
    ['', '599 12 34 56', '', '', 'empty'],
    ['ნინო', '', '', '', 'ok'],
    ['ნინო', '', '', '', 'duplicate'],
  ]);
  assert.deepEqual(list(' \n'), []);
});

test('ტელეფონის ნორმალიზება', () => {
  assert.equal(tp.normalizePhone('599124408'), '599 12 44 08');
  assert.equal(tp.normalizePhone('(599) 12-44-08'), '599 12 44 08');
  assert.equal(tp.normalizePhone('+995599124408'), '599 12 44 08');
  assert.equal(tp.normalizePhone('0415 22 33 44'), '0415 22 33 44');
  assert.equal(tp.normalizePhone(''), '');
});

test('„სახელი“ და „გვარი“ ცალკე სვეტებად — ერთ სახელად ერთიანდება', () => {
  const { rows } = tp.parse('სახელი\tგვარი\tტელეფონი\nგიორგი\tბერიძე\t599123456\nნინო\tბერიძე\t599000000');
  const { header, mapping } = tp.guessMapping(rows);
  assert.deepEqual(mapping, ['name', 'name', 'phone']);
  const members = tp.toMembers(rows, mapping, header, []);
  assert.deepEqual(members.map((m) => [m.name, m.status]), [['გიორგი ბერიძე', 'ok'], ['ნინო ბერიძე', 'ok']]);
});

test('წევრების ცხრილში ჩასმა: „ძმა“/„და“/„პიონერი“ უჯრის მნიშვნელობაა და არა სათაური', () => {
  assert.equal(tp.memberHeaderKeys(['გიორგი ბერიძე', '599123456', '', '', 'ძმა']), null);
  assert.equal(tp.memberHeaderKeys(['ნინო ბერიძე', '599123456', 'და', 'პიონერი']), null);
  for (const one of ['ძმა', 'და', 'პიონერი']) assert.equal(tp.memberHeaderKeys([one]), null, one);
  assert.equal(tp.memberHeaderKeys(['constructor', '']), null);
  // ნამდვილი სათაური ისევ ამოიცნობა, ორაზროვანი სვეტებითაც
  assert.deepEqual(tp.memberHeaderKeys(['სახელი, გვარი', 'ტელეფონი', 'ძმა / და', 'პიონერი', 'ჯგუფი']), ['name', 'phone', 'gender', 'pioneer', 'groupId']);
  assert.deepEqual(tp.memberHeaderKeys(['სახელი', 'ძმა', 'რაღაც']), ['name', 'gender', 'skip']);
  assert.deepEqual(tp.memberHeaderKeys(['ვინ', 'ტელეფონი']), ['name', 'phone'], 'სახელი — პირველი უცნობი სვეტი');
});
