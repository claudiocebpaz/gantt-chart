import { deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Fixture, type UserRecord, createFixture, expectStatus } from './helpers/fixtures';
import { type EphemeralPocketBase, startPb } from './helpers/pb';

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = new Uint8Array(4 + data.length);
  body.set(Buffer.from(type, 'ascii'), 0);
  body.set(data, 4);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.set(body, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

/** PNG RGB de `size`×`size` píxeles, con un degradé, armado a mano (sin dependencias). */
function makePng(size: number): Uint8Array<ArrayBuffer> {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // profundidad de bits
  ihdr[9] = 2; // color type: RGB
  const rows: Buffer[] = [];
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 3); // filtro 0 + píxeles
    for (let x = 0; x < size; x += 1) row.set([(x * 255) / size, (y * 255) / size, 0xd2], 1 + x * 3);
    rows.push(row);
  }
  return new Uint8Array(Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', new Uint8Array(0)),
  ]));
}

describe('avatar de usuario', () => {
  let pb: EphemeralPocketBase;
  let fx: Fixture;

  beforeAll(async () => {
    pb = await startPb();
    fx = await createFixture(pb);
  });

  afterAll(async () => {
    await pb?.stop();
  });

  it('un usuario sube su avatar y PocketBase sirve los thumbs 100x100 y 40x40', async () => {
    const png = makePng(200);
    const updated = await fx.member.client
      .collection('users')
      .update<UserRecord>(fx.member.record.id, { avatar: new File([png], 'avatar.png', { type: 'image/png' }) });
    expect(updated.avatar).toMatch(/\.png$/);

    const sizes: number[] = [];
    for (const thumb of ['100x100', '40x40']) {
      const url = fx.member.client.files.getURL(updated, updated.avatar, { thumb });
      const res = await fetch(url);
      expect(res.status, thumb).toBe(200);
      expect(res.headers.get('content-type')).toMatch(/^image\//);
      const bytes = new Uint8Array(await res.arrayBuffer());
      // Firma PNG (el thumb de un PNG sale en PNG).
      expect([...bytes.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
      sizes.push(bytes.length);
    }
    // Se generaron thumbs distintos del original y entre sí.
    const original = await fetch(fx.member.client.files.getURL(updated, updated.avatar));
    const originalBytes = new Uint8Array(await original.arrayBuffer());
    expect(originalBytes.length).toBe(png.length);
    expect(sizes[0]).not.toBe(originalBytes.length);
    expect(sizes[1]).not.toBe(sizes[0]);
  });

  it('un archivo que no es imagen se rechaza (400)', async () => {
    await expectStatus(
      fx.member.client
        .collection('users')
        .update(fx.member.record.id, { avatar: new File(['no soy una imagen'], 'x.txt', { type: 'text/plain' }) }),
      400,
    );
  });

  it('un member no cambia el avatar de otro usuario (404)', async () => {
    await expectStatus(
      fx.member.client
        .collection('users')
        .update(fx.nonMember.record.id, { avatar: new File([makePng(8)], 'a.png', { type: 'image/png' }) }),
      404,
    );
  });
});
