import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

// Road distance in km from the main Rustenburg taxi rank (Scheiding Street),
// measured with OSRM. Delivery is R3/km one way, x4 trips. Admin can edit these.
const RUSTENBURG = [
  ["Zinniaville", 3.2], ["Geelhoutpark", 3.1], ["Cashan", 4.3], ["Tlhabane", 4.4],
  ["Protea Park", 5.0], ["Safari Gardens", 5.6], ["Sunrise Park", 5.9], ["Seraleng", 10.3],
  ["Meriting", 12.1], ["Boitekong", 12.2], ["Kanana", 12.3], ["Mfidikwe", 13.7],
  ["Phokeng", 13.8], ["Freedom Park", 16.0], ["Bleskop", 16.9], ["Photsaneng", 18.6],
  ["Thekwane", 22.9], ["Rankelenyane", 29.7], ["Marikana", 38.5], ["Mooinooi", 38.9],
  ["Monakato", 39.3], ["Lethabong", 41.6], ["Bethanie", 49.4], ["Mogwase", 56.1],
];

try {
  for (const category of [{ slug: "clothing", name: "Clothing" }, { slug: "shoes", name: "Shoes" }]) await prisma.category.upsert({ where: { slug: category.slug }, update: { name: category.name }, create: category });
  const area = await prisma.serviceArea.upsert({ where: { name: "Rustenburg" }, update: {}, create: { name: "Rustenburg", active: true } });
  // Only creates missing locations, so admin edits to distances are kept.
  for (const [name, km] of RUSTENBURG) await prisma.deliveryLocation.upsert({ where: { serviceAreaId_name: { serviceAreaId: area.id, name } }, update: {}, create: { serviceAreaId: area.id, name, distanceMetres: Math.round(km * 1000) } });
  console.log(`Seeded clothing and shoes, and ${RUSTENBURG.length} Rustenburg delivery locations.`);
} finally { await prisma.$disconnect(); }
