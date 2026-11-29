/**
 * Generates public/data/bulacan_prototype.json with REAL Bulacan LGU coordinates,
 * 72 representative Bulacan barangays (~3.7M total population), an arterial/secondary
 * Bulacan road graph (with elevated NLEX/Plaridel Bypass corridors), prototype flood
 * hazard zones (5-yr, 25-yr, 100-yr), and calibrated logistic regression weights.
 *
 * Phase 2 replacement: overwrite public/data/bulacan_prototype.json from the Python
 * NOAH + OSM + PSA pipeline using the exact same JSON schema.
 */
import fs from "node:fs";
import path from "node:path";

const HUBS_RAW = [
  { id: "hub_malolos", name: "PDRRMO Capitol HQ (Malolos)", lgu: "Malolos", zone: "coastal_lowland", lat: 14.8527, lng: 120.8160, isCurrentBase: true, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_calumpit", name: "Calumpit Elevated Staging (NLEX/MacArthur)", lgu: "Calumpit", zone: "coastal_lowland", lat: 14.9180, lng: 120.7740, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: false, yr100: false } },
  { id: "hub_hagonoy", name: "Hagonoy Poblacion Staging", lgu: "Hagonoy", zone: "coastal_lowland", lat: 14.8365, lng: 120.7360, isCurrentBase: false, dry: { normal: true, yr5: false, yr25: false, yr100: false } },
  { id: "hub_paombong", name: "Paombong Municipal Hall", lgu: "Paombong", zone: "coastal_lowland", lat: 14.8325, lng: 120.7905, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: false, yr100: false } },
  { id: "hub_bulakan", name: "Bulakan Municipal Staging", lgu: "Bulakan", zone: "coastal_lowland", lat: 14.7935, lng: 120.8795, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: false, yr100: false } },
  { id: "hub_guiguinto", name: "Guiguinto NLEX Tabang Hub", lgu: "Guiguinto", zone: "central_plains", lat: 14.8445, lng: 120.8735, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_balagtas", name: "Balagtas NLEX Exit Staging", lgu: "Balagtas", zone: "urban_south", lat: 14.8220, lng: 120.9105, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_bocaue", name: "Bocaue NLEX / Philippine Arena Hub", lgu: "Bocaue", zone: "urban_south", lat: 14.7975, lng: 120.9410, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_marilao", name: "Marilao NLEX / Loma de Gato Hub", lgu: "Marilao", zone: "urban_south", lat: 14.7650, lng: 120.9680, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_meycauayan", name: "Meycauayan NLEX East Hub", lgu: "Meycauayan", zone: "urban_south", lat: 14.7420, lng: 120.9720, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_obando", name: "Obando Town Center Staging", lgu: "Obando", zone: "coastal_lowland", lat: 14.7075, lng: 120.9375, isCurrentBase: false, dry: { normal: true, yr5: false, yr25: false, yr100: false } },
  { id: "hub_stamaria", name: "Santa Maria Municipal Hub", lgu: "Santa Maria", zone: "urban_south", lat: 14.8195, lng: 120.9570, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_sjdm", name: "San Jose del Monte City Hall Hub", lgu: "San Jose del Monte", zone: "upland_east", lat: 14.8140, lng: 121.0455, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_plaridel", name: "Plaridel Bypass Junction Hub", lgu: "Plaridel", zone: "central_plains", lat: 14.8895, lng: 120.8615, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_pulilan", name: "Pulilan NLEX Exit Hub", lgu: "Pulilan", zone: "central_plains", lat: 14.9045, lng: 120.8485, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_baliwag", name: "Baliwag City Hall / DRRMO Hub", lgu: "Baliwag", zone: "central_plains", lat: 14.9550, lng: 120.8975, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_bustos", name: "Bustos Municipal Hub", lgu: "Bustos", zone: "central_plains", lat: 14.9555, lng: 120.9165, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_pandi", name: "Pandi Municipal Hall Hub", lgu: "Pandi", zone: "central_plains", lat: 14.8655, lng: 120.9570, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_angat", name: "Angat Municipal Hub", lgu: "Angat", zone: "upland_east", lat: 14.9285, lng: 121.0305, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_norzagaray", name: "Norzagaray Municipal Hub", lgu: "Norzagaray", zone: "upland_east", lat: 14.9085, lng: 121.0465, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_sanrafael", name: "San Rafael Maharlika Hub", lgu: "San Rafael", zone: "central_plains", lat: 14.9625, lng: 120.9610, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_sanildefonso", name: "San Ildefonso Municipal Hub", lgu: "San Ildefonso", zone: "central_plains", lat: 15.0785, lng: 120.9415, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_sanmiguel", name: "San Miguel Municipal Hub", lgu: "San Miguel", zone: "central_plains", lat: 15.1455, lng: 120.9780, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
  { id: "hub_drt", name: "Doña Remedios Trinidad Hub", lgu: "Doña Remedios Trinidad", zone: "upland_east", lat: 15.0045, lng: 121.0875, isCurrentBase: false, dry: { normal: true, yr5: true, yr25: true, yr100: true } },
];

// 72 representative Bulacan barangay clusters (3 per LGU) with approximate PSA 2020 scale populations
const BARANGAYS_RAW = [
  // Malolos (~261k)
  { id: "b_mal_1", name: "Guinhawa / Mojon (Malolos)", lgu: "Malolos", hub: "hub_malolos", zone: "coastal_lowland", lat: 14.8550, lng: 120.8220, pop: 105000, fl: [0, 0, 1, 2], roadFl: [0, 0, 1, 1] },
  { id: "b_mal_2", name: "Sumapang Matanda / Dakila", lgu: "Malolos", hub: "hub_malolos", zone: "coastal_lowland", lat: 14.8640, lng: 120.8340, pop: 96000, fl: [0, 1, 1, 2], roadFl: [0, 0, 1, 1] },
  { id: "b_mal_3", name: "Pamarawan / Caliligawan (Coastal)", lgu: "Malolos", hub: "hub_malolos", zone: "coastal_lowland", lat: 14.7870, lng: 120.8120, pop: 60000, fl: [0, 2, 3, 3], roadFl: [0, 2, 3, 3] },

  // Calumpit (~118k)
  { id: "b_cal_1", name: "Iba O'Este / Longos", lgu: "Calumpit", hub: "hub_calumpit", zone: "coastal_lowland", lat: 14.9010, lng: 120.7850, pop: 46000, fl: [0, 1, 2, 3], roadFl: [0, 1, 2, 2] },
  { id: "b_cal_2", name: "Frances / Meysulao (Riverbank)", lgu: "Calumpit", hub: "hub_calumpit", zone: "coastal_lowland", lat: 14.9290, lng: 120.7420, pop: 38000, fl: [0, 2, 3, 3], roadFl: [0, 2, 3, 3] },
  { id: "b_cal_3", name: "San Marcos / Balungao", lgu: "Calumpit", hub: "hub_calumpit", zone: "coastal_lowland", lat: 14.9090, lng: 120.8050, pop: 34000, fl: [0, 1, 2, 2], roadFl: [0, 0, 1, 2] },

  // Hagonoy (~133k)
  { id: "b_hag_1", name: "San Sebastian / Sto. Niño", lgu: "Hagonoy", hub: "hub_hagonoy", zone: "coastal_lowland", lat: 14.8390, lng: 120.7330, pop: 52000, fl: [0, 2, 3, 3], roadFl: [0, 1, 2, 3] },
  { id: "b_hag_2", name: "San Juan / Sta. Elena", lgu: "Hagonoy", hub: "hub_hagonoy", zone: "coastal_lowland", lat: 14.8570, lng: 120.7490, pop: 44000, fl: [0, 1, 2, 3], roadFl: [0, 1, 2, 3] },
  { id: "b_hag_3", name: "Pugad / Tibaguin (Coastal Island)", lgu: "Hagonoy", hub: "hub_hagonoy", zone: "coastal_lowland", lat: 14.7910, lng: 120.7150, pop: 37000, fl: [0, 3, 3, 3], roadFl: [0, 3, 3, 3] },

  // Paombong (~56k)
  { id: "b_pao_1", name: "Poblacion / San Isidro I", lgu: "Paombong", hub: "hub_paombong", zone: "coastal_lowland", lat: 14.8340, lng: 120.7890, pop: 24000, fl: [0, 1, 2, 3], roadFl: [0, 1, 1, 2] },
  { id: "b_pao_2", name: "Kapitangan / Sto. Rosario", lgu: "Paombong", hub: "hub_paombong", zone: "coastal_lowland", lat: 14.8530, lng: 120.7860, pop: 19000, fl: [0, 1, 2, 2], roadFl: [0, 0, 1, 2] },
  { id: "b_pao_3", name: "Masukol / Santa Cruz (Coastal)", lgu: "Paombong", hub: "hub_paombong", zone: "coastal_lowland", lat: 14.7950, lng: 120.7740, pop: 13000, fl: [0, 2, 3, 3], roadFl: [0, 2, 3, 3] },

  // Bulakan (~81k)
  { id: "b_bul_1", name: "San Jose / Matungao", lgu: "Bulakan", hub: "hub_bulakan", zone: "coastal_lowland", lat: 14.7980, lng: 120.8830, pop: 33000, fl: [0, 1, 2, 3], roadFl: [0, 0, 1, 2] },
  { id: "b_bul_2", name: "Pitpitan / Maysantol", lgu: "Bulakan", hub: "hub_bulakan", zone: "coastal_lowland", lat: 14.8120, lng: 120.8690, pop: 26000, fl: [0, 1, 2, 2], roadFl: [0, 0, 1, 2] },
  { id: "b_bul_3", name: "Taliptip / Bambang (Coastal)", lgu: "Bulakan", hub: "hub_bulakan", zone: "coastal_lowland", lat: 14.7610, lng: 120.8880, pop: 22000, fl: [0, 2, 3, 3], roadFl: [0, 2, 3, 3] },

  // Guiguinto (~113k)
  { id: "b_gui_1", name: "Tabang / Sta. Rita", lgu: "Guiguinto", hub: "hub_guiguinto", zone: "central_plains", lat: 14.8470, lng: 120.8680, pop: 46000, fl: [0, 0, 1, 2], roadFl: [0, 0, 0, 1] },
  { id: "b_gui_2", name: "Tuktukan / Poblacion", lgu: "Guiguinto", hub: "hub_guiguinto", zone: "central_plains", lat: 14.8310, lng: 120.8850, pop: 39000, fl: [0, 1, 1, 2], roadFl: [0, 0, 1, 1] },
  { id: "b_gui_3", name: "Malibong Bata / Tiaong", lgu: "Guiguinto", hub: "hub_guiguinto", zone: "central_plains", lat: 14.8550, lng: 120.9030, pop: 28000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },

  // Balagtas (~77k)
  { id: "b_bal_1", name: "Wawa / Borol 1st", lgu: "Balagtas", hub: "hub_balagtas", zone: "urban_south", lat: 14.8140, lng: 120.9090, pop: 32000, fl: [0, 1, 2, 2], roadFl: [0, 0, 1, 2] },
  { id: "b_bal_2", name: "Santol / Dalig", lgu: "Balagtas", hub: "hub_balagtas", zone: "urban_south", lat: 14.8320, lng: 120.9220, pop: 26000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_bal_3", name: "Panginay / San Juan", lgu: "Balagtas", hub: "hub_balagtas", zone: "urban_south", lat: 14.8040, lng: 120.9010, pop: 19000, fl: [0, 1, 2, 3], roadFl: [0, 1, 1, 2] },

  // Bocaue (~141k)
  { id: "b_boc_1", name: "Lolomboy / Bunlo", lgu: "Bocaue", hub: "hub_bocaue", zone: "urban_south", lat: 14.7930, lng: 120.9290, pop: 58000, fl: [0, 1, 2, 3], roadFl: [0, 1, 1, 2] },
  { id: "b_boc_2", name: "Taal / Tambubong", lgu: "Bocaue", hub: "hub_bocaue", zone: "urban_south", lat: 14.8080, lng: 120.9460, pop: 49000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_boc_3", name: "Batia / Igulot", lgu: "Bocaue", hub: "hub_bocaue", zone: "urban_south", lat: 14.8220, lng: 120.9410, pop: 34000, fl: [0, 0, 1, 2], roadFl: [0, 0, 0, 1] },

  // Marilao (~254k)
  { id: "b_mar_1", name: "Abangan Sur / Poblacion", lgu: "Marilao", hub: "hub_marilao", zone: "urban_south", lat: 14.7560, lng: 120.9470, pop: 92000, fl: [0, 1, 2, 3], roadFl: [0, 1, 2, 2] },
  { id: "b_mar_2", name: "Loma de Gato / Prenza", lgu: "Marilao", hub: "hub_marilao", zone: "urban_south", lat: 14.7730, lng: 120.9850, pop: 98000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_mar_3", name: "Saog / Lambakin", lgu: "Marilao", hub: "hub_marilao", zone: "urban_south", lat: 14.7630, lng: 120.9610, pop: 64000, fl: [0, 1, 1, 2], roadFl: [0, 0, 1, 1] },

  // Meycauayan (~225k)
  { id: "b_mey_1", name: "Saluysoy / Malhacan", lgu: "Meycauayan", hub: "hub_meycauayan", zone: "urban_south", lat: 14.7380, lng: 120.9620, pop: 88000, fl: [0, 1, 2, 3], roadFl: [0, 1, 1, 2] },
  { id: "b_mey_2", name: "Camalig / Perez / Bahay Pare", lgu: "Meycauayan", hub: "hub_meycauayan", zone: "urban_south", lat: 14.7510, lng: 120.9960, pop: 82000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_mey_3", name: "Bancal / Bayugo (Lowland)", lgu: "Meycauayan", hub: "hub_meycauayan", zone: "urban_south", lat: 14.7310, lng: 120.9480, pop: 55000, fl: [0, 2, 3, 3], roadFl: [0, 1, 2, 3] },

  // Obando (~60k)
  { id: "b_oba_1", name: "Paliwas / Pag-asa", lgu: "Obando", hub: "hub_obando", zone: "coastal_lowland", lat: 14.7090, lng: 120.9380, pop: 25000, fl: [0, 2, 3, 3], roadFl: [0, 1, 2, 3] },
  { id: "b_oba_2", name: "Tawiran / Paco", lgu: "Obando", hub: "hub_obando", zone: "coastal_lowland", lat: 14.7210, lng: 120.9280, pop: 21000, fl: [0, 2, 3, 3], roadFl: [0, 2, 3, 3] },
  { id: "b_oba_3", name: "Binuangan / Salambao (Coastal)", lgu: "Obando", hub: "hub_obando", zone: "coastal_lowland", lat: 14.7030, lng: 120.9130, pop: 14000, fl: [0, 3, 3, 3], roadFl: [0, 3, 3, 3] },

  // Santa Maria (~290k)
  { id: "b_stm_1", name: "Poblacion / Guyong", lgu: "Santa Maria", hub: "hub_stamaria", zone: "urban_south", lat: 14.8210, lng: 120.9580, pop: 112000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_stm_2", name: "Cay Pombo / Pulong Buhangin", lgu: "Santa Maria", hub: "hub_stamaria", zone: "urban_south", lat: 14.8480, lng: 120.9850, pop: 108000, fl: [0, 0, 0, 1], roadFl: [0, 0, 0, 0] },
  { id: "b_stm_3", name: "Catmon / Bulac", lgu: "Santa Maria", hub: "hub_stamaria", zone: "urban_south", lat: 14.8370, lng: 120.9670, pop: 70000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },

  // San Jose del Monte (~651k - largest city in Bulacan, elevated upland)
  { id: "b_sjdm_1", name: "Muzon / Gaya-Gaya", lgu: "San Jose del Monte", hub: "hub_sjdm", zone: "upland_east", lat: 14.8050, lng: 121.0220, pop: 235000, fl: [0, 0, 0, 0], roadFl: [0, 0, 0, 0] },
  { id: "b_sjdm_2", name: "Tungkong Mangga / Sto. Cristo", lgu: "San Jose del Monte", hub: "hub_sjdm", zone: "upland_east", lat: 14.8120, lng: 121.0690, pop: 226000, fl: [0, 0, 0, 0], roadFl: [0, 0, 0, 0] },
  { id: "b_sjdm_3", name: "Minuyan / Sapang Palay", lgu: "San Jose del Monte", hub: "hub_sjdm", zone: "upland_east", lat: 14.8440, lng: 121.0510, pop: 190000, fl: [0, 0, 0, 1], roadFl: [0, 0, 0, 0] },

  // Plaridel (~114k)
  { id: "b_pla_1", name: "Banga 1st / Poblacion", lgu: "Plaridel", hub: "hub_plaridel", zone: "central_plains", lat: 14.8860, lng: 120.8580, pop: 46000, fl: [0, 0, 1, 2], roadFl: [0, 0, 1, 1] },
  { id: "b_pla_2", name: "Sipat / Dampol", lgu: "Plaridel", hub: "hub_plaridel", zone: "central_plains", lat: 14.8920, lng: 120.8320, pop: 36000, fl: [0, 1, 2, 2], roadFl: [0, 0, 1, 2] },
  { id: "b_pla_3", name: "Agnaya / Lumang Bayan", lgu: "Plaridel", hub: "hub_plaridel", zone: "central_plains", lat: 14.8810, lng: 120.8850, pop: 32000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },

  // Pulilan (~108k)
  { id: "b_pul_1", name: "Cutcot / Poblacion", lgu: "Pulilan", hub: "hub_pulilan", zone: "central_plains", lat: 14.9020, lng: 120.8490, pop: 44000, fl: [0, 0, 1, 2], roadFl: [0, 0, 1, 1] },
  { id: "b_pul_2", name: "Dampol 1st / Lumbac", lgu: "Pulilan", hub: "hub_pulilan", zone: "central_plains", lat: 14.9080, lng: 120.8220, pop: 34000, fl: [0, 1, 2, 3], roadFl: [0, 1, 1, 2] },
  { id: "b_pul_3", name: "Taal / Sto. Cristo", lgu: "Pulilan", hub: "hub_pulilan", zone: "central_plains", lat: 14.9220, lng: 120.8710, pop: 30000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },

  // Baliwag (~168k)
  { id: "b_bwa_1", name: "Poblacion / Bagong Nayon", lgu: "Baliwag", hub: "hub_baliwag", zone: "central_plains", lat: 14.9560, lng: 120.8960, pop: 72000, fl: [0, 0, 1, 2], roadFl: [0, 0, 0, 1] },
  { id: "b_bwa_2", name: "Sabang / Tarcan", lgu: "Baliwag", hub: "hub_baliwag", zone: "central_plains", lat: 14.9460, lng: 120.8810, pop: 54000, fl: [0, 1, 1, 2], roadFl: [0, 0, 1, 1] },
  { id: "b_bwa_3", name: "Tangos / Hinukay", lgu: "Baliwag", hub: "hub_baliwag", zone: "central_plains", lat: 14.9740, lng: 120.8760, pop: 42000, fl: [0, 1, 2, 2], roadFl: [0, 0, 1, 2] },

  // Bustos (~77k)
  { id: "b_bus_1", name: "Poblacion / Tanawan", lgu: "Bustos", hub: "hub_bustos", zone: "central_plains", lat: 14.9550, lng: 120.9160, pop: 32000, fl: [0, 0, 1, 2], roadFl: [0, 0, 0, 1] },
  { id: "b_bus_2", name: "Tibagan / Bonga Mayor", lgu: "Bustos", hub: "hub_bustos", zone: "central_plains", lat: 14.9510, lng: 120.9410, pop: 25000, fl: [0, 1, 2, 2], roadFl: [0, 0, 1, 2] },
  { id: "b_bus_3", name: "Malamig / Liciada", lgu: "Bustos", hub: "hub_bustos", zone: "central_plains", lat: 14.9220, lng: 120.9270, pop: 20000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },

  // Pandi (~155k)
  { id: "b_pan_1", name: "Poblacion / Bunsuran 1st", lgu: "Pandi", hub: "hub_pandi", zone: "central_plains", lat: 14.8660, lng: 120.9580, pop: 62000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_pan_2", name: "Mapulang Lupa / Cacarong", lgu: "Pandi", hub: "hub_pandi", zone: "central_plains", lat: 14.8880, lng: 120.9680, pop: 52000, fl: [0, 0, 0, 1], roadFl: [0, 0, 0, 0] },
  { id: "b_pan_3", name: "Siling Bata / Bagong Barrio", lgu: "Pandi", hub: "hub_pandi", zone: "central_plains", lat: 14.8550, lng: 120.9350, pop: 41000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },

  // Angat (~65k)
  { id: "b_ang_1", name: "Sta. Cruz / San Roque", lgu: "Angat", hub: "hub_angat", zone: "upland_east", lat: 14.9290, lng: 121.0310, pop: 27000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_ang_2", name: "Marungko / Sulucan", lgu: "Angat", hub: "hub_angat", zone: "upland_east", lat: 14.9410, lng: 121.0050, pop: 21000, fl: [0, 1, 2, 2], roadFl: [0, 0, 1, 1] },
  { id: "b_ang_3", name: "Banaban / Baybay", lgu: "Angat", hub: "hub_angat", zone: "upland_east", lat: 14.9380, lng: 121.0550, pop: 17000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },

  // Norzagaray (~136k)
  { id: "b_nor_1", name: "Poblacion / Tigbe", lgu: "Norzagaray", hub: "hub_norzagaray", zone: "upland_east", lat: 14.9060, lng: 121.0440, pop: 56000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_nor_2", name: "Minuyan / Bigte", lgu: "Norzagaray", hub: "hub_norzagaray", zone: "upland_east", lat: 14.8720, lng: 121.0480, pop: 48000, fl: [0, 0, 0, 1], roadFl: [0, 0, 0, 0] },
  { id: "b_nor_3", name: "Matictic / San Lorenzo", lgu: "Norzagaray", hub: "hub_norzagaray", zone: "upland_east", lat: 14.9180, lng: 121.0840, pop: 32000, fl: [0, 0, 1, 2], roadFl: [0, 0, 1, 1] },

  // San Rafael (~103k)
  { id: "b_srf_1", name: "Sampaloc / Poblacion", lgu: "San Rafael", hub: "hub_sanrafael", zone: "central_plains", lat: 14.9690, lng: 120.9580, pop: 42000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_srf_2", name: "Tambubong / Caingin", lgu: "San Rafael", hub: "hub_sanrafael", zone: "central_plains", lat: 14.9850, lng: 120.9350, pop: 34000, fl: [0, 0, 1, 2], roadFl: [0, 0, 1, 1] },
  { id: "b_srf_3", name: "Cruz na Daan / Mabalas-balas", lgu: "San Rafael", hub: "hub_sanrafael", zone: "central_plains", lat: 15.0120, lng: 120.9560, pop: 27000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },

  // San Ildefonso (~115k)
  { id: "b_sil_1", name: "Poblacion / Anyatam", lgu: "San Ildefonso", hub: "hub_sanildefonso", zone: "central_plains", lat: 15.0780, lng: 120.9410, pop: 47000, fl: [0, 0, 1, 2], roadFl: [0, 0, 0, 1] },
  { id: "b_sil_2", name: "Malipampang / Maasim", lgu: "San Ildefonso", hub: "hub_sanildefonso", zone: "central_plains", lat: 15.0410, lng: 120.9470, pop: 38000, fl: [0, 1, 1, 2], roadFl: [0, 0, 1, 1] },
  { id: "b_sil_3", name: "Akle / Garlang", lgu: "San Ildefonso", hub: "hub_sanildefonso", zone: "central_plains", lat: 15.0860, lng: 121.0080, pop: 30000, fl: [0, 0, 0, 1], roadFl: [0, 0, 0, 0] },

  // San Miguel (~172k)
  { id: "b_smg_1", name: "Poblacion / San Jose", lgu: "San Miguel", hub: "hub_sanmiguel", zone: "central_plains", lat: 15.1460, lng: 120.9780, pop: 68000, fl: [0, 1, 2, 3], roadFl: [0, 0, 1, 2] },
  { id: "b_smg_2", name: "Camias / Salangan", lgu: "San Miguel", hub: "hub_sanmiguel", zone: "central_plains", lat: 15.1640, lng: 120.9590, pop: 58000, fl: [0, 1, 2, 2], roadFl: [0, 0, 1, 2] },
  { id: "b_smg_3", name: "Sibul / Biak-na-Bato", lgu: "San Miguel", hub: "hub_sanmiguel", zone: "central_plains", lat: 15.1660, lng: 121.0520, pop: 46000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },

  // Doña Remedios Trinidad (~28k)
  { id: "b_drt_1", name: "Pulong Sampalok", lgu: "Doña Remedios Trinidad", hub: "hub_drt", zone: "upland_east", lat: 15.0040, lng: 121.0870, pop: 12000, fl: [0, 0, 0, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_drt_2", name: "Camachile / Bayabas", lgu: "Doña Remedios Trinidad", hub: "hub_drt", zone: "upland_east", lat: 14.9720, lng: 121.0740, pop: 9000, fl: [0, 0, 1, 1], roadFl: [0, 0, 0, 1] },
  { id: "b_drt_3", name: "Kalawakan / Talbak", lgu: "Doña Remedios Trinidad", hub: "hub_drt", zone: "upland_east", lat: 15.0850, lng: 121.1120, pop: 7000, fl: [0, 0, 1, 2], roadFl: [0, 0, 1, 1] },
];

// Arterial & secondary road backbone between the 24 LGU hubs (approximate real Bulacan corridors)
// Format: [fromHubId, toHubId, roadName, baseSpeedKmh, isBridgeOrElevated, [flNormal, fl5, fl25, fl100]]
const BACKBONE_EDGES = [
  // NLEX Elevated Express Corridor (stays passable in floods!)
  ["hub_meycauayan", "hub_marilao", "NLEX (Meycauayan-Marilao Viaduct)", 75, true, [0, 0, 0, 0]],
  ["hub_marilao", "hub_bocaue", "NLEX (Marilao-Bocaue)", 75, true, [0, 0, 0, 0]],
  ["hub_bocaue", "hub_balagtas", "NLEX (Bocaue-Balagtas)", 75, true, [0, 0, 0, 0]],
  ["hub_balagtas", "hub_guiguinto", "NLEX (Balagtas-Tabang)", 75, true, [0, 0, 0, 0]],
  ["hub_guiguinto", "hub_plaridel", "NLEX / Tabang-Plaridel Spur", 65, true, [0, 0, 0, 0]],
  ["hub_plaridel", "hub_pulilan", "NLEX (Plaridel-Pulilan)", 70, true, [0, 0, 0, 0]],

  // Plaridel Bypass Road (Elevated arterial)
  ["hub_balagtas", "hub_pandi", "Plaridel Bypass (Balagtas-Pandi)", 65, true, [0, 0, 0, 0]],
  ["hub_pandi", "hub_bustos", "Plaridel Bypass (Pandi-Bustos)", 65, true, [0, 0, 0, 0]],
  ["hub_bustos", "hub_sanrafael", "Plaridel Bypass (Bustos-San Rafael)", 65, true, [0, 0, 0, 0]],

  // MacArthur Highway (prone to flooding in Marilao/Bocaue/Malolos/Calumpit)
  ["hub_meycauayan", "hub_marilao", "MacArthur Hwy (Meycauayan-Marilao)", 38, false, [0, 1, 2, 3]],
  ["hub_marilao", "hub_bocaue", "MacArthur Hwy (Marilao-Bocaue)", 38, false, [0, 1, 2, 3]],
  ["hub_bocaue", "hub_balagtas", "MacArthur Hwy (Bocaue-Balagtas)", 40, false, [0, 1, 2, 2]],
  ["hub_balagtas", "hub_guiguinto", "MacArthur Hwy (Balagtas-Guiguinto)", 42, false, [0, 0, 1, 2]],
  ["hub_guiguinto", "hub_malolos", "MacArthur Hwy (Tabang-Malolos)", 45, false, [0, 0, 1, 1]],
  ["hub_malolos", "hub_calumpit", "MacArthur Hwy (Malolos-Calumpit)", 42, false, [0, 1, 2, 3]],
  ["hub_malolos", "hub_plaridel", "Malolos-Plaridel Provincial Rd", 45, false, [0, 0, 1, 1]],
  ["hub_pulilan", "hub_calumpit", "Pulilan-Calumpit Regional Rd", 44, false, [0, 1, 2, 2]],

  // Coastal / Lowland connectors (flood heavily)
  ["hub_malolos", "hub_paombong", "Malolos-Paombong Rd", 36, false, [0, 1, 2, 3]],
  ["hub_paombong", "hub_hagonoy", "Paombong-Hagonoy Provincial Rd", 35, false, [0, 2, 3, 3]],
  ["hub_calumpit", "hub_hagonoy", "Calumpit-Hagonoy Rd", 36, false, [0, 1, 2, 3]],
  ["hub_malolos", "hub_bulakan", "Malolos-Bulakan Coastal Rd", 38, false, [0, 1, 2, 3]],
  ["hub_guiguinto", "hub_bulakan", "Guiguinto-Bulakan Rd", 38, false, [0, 1, 2, 2]],
  ["hub_balagtas", "hub_bulakan", "Balagtas-Bulakan Rd", 38, false, [0, 1, 2, 3]],
  ["hub_meycauayan", "hub_obando", "Meycauayan-Obando Rd", 32, false, [0, 2, 3, 3]],
  ["hub_bulakan", "hub_obando", "Bulakan-Obando Coastal Link", 30, false, [0, 2, 3, 3]],

  // Urban East / Foothills
  ["hub_bocaue", "hub_stamaria", "Fortunato Halili Ave (Bocaue-Sta. Maria)", 44, false, [0, 0, 1, 1]],
  ["hub_marilao", "hub_stamaria", "Marilao-Sta. Maria Rd", 42, false, [0, 0, 0, 1]],
  ["hub_meycauayan", "hub_sjdm", "Meycauayan-Camalig-SJDM Rd", 42, false, [0, 0, 0, 1]],
  ["hub_marilao", "hub_sjdm", "Loma de Gato-Muzon Rd", 42, false, [0, 0, 0, 1]],
  ["hub_stamaria", "hub_sjdm", "Sta. Maria-Tungkong Mangga Rd", 46, false, [0, 0, 0, 0]],
  ["hub_stamaria", "hub_pandi", "Sta. Maria-Pandi Rd", 45, false, [0, 0, 0, 1]],
  ["hub_stamaria", "hub_norzagaray", "Sta. Maria-Norzagaray Rd", 48, false, [0, 0, 0, 1]],
  ["hub_sjdm", "hub_norzagaray", "Quirino Hwy / Bigte-Norzagaray Rd", 48, false, [0, 0, 0, 0]],
  ["hub_norzagaray", "hub_angat", "Norzagaray-Angat Rd", 46, false, [0, 0, 0, 1]],
  ["hub_pandi", "hub_angat", "Pandi-Angat Rd", 45, false, [0, 0, 1, 1]],

  // Central & Northern Maharlika Corridor
  ["hub_plaridel", "hub_baliwag", "Cagayan Valley Rd (Plaridel-Baliwag)", 52, false, [0, 0, 1, 1]],
  ["hub_pulilan", "hub_baliwag", "Pulilan-Baliwag Rd", 50, false, [0, 0, 1, 2]],
  ["hub_baliwag", "hub_bustos", "Baliwag-Bustos Bridge", 45, true, [0, 0, 0, 1]],
  ["hub_bustos", "hub_angat", "Bustos-Angat Rd", 48, false, [0, 0, 1, 1]],
  ["hub_baliwag", "hub_sanrafael", "Cagayan Valley Rd (Baliwag-San Rafael)", 55, false, [0, 0, 0, 1]],
  ["hub_angat", "hub_sanrafael", "Angat-San Rafael Rd", 46, false, [0, 0, 1, 1]],
  ["hub_angat", "hub_drt", "Angat-DRT Mountain Rd", 40, false, [0, 0, 0, 1]],
  ["hub_sanrafael", "hub_drt", "San Rafael-DRT Rd", 42, false, [0, 0, 0, 1]],
  ["hub_sanrafael", "hub_sanildefonso", "Maharlika Hwy (San Rafael-San Ildefonso)", 58, false, [0, 0, 0, 1]],
  ["hub_sanildefonso", "hub_sanmiguel", "Maharlika Hwy (San Ildefonso-San Miguel)", 58, false, [0, 0, 1, 2]],
  ["hub_sanildefonso", "hub_drt", "San Ildefonso-Akle-DRT Rd", 40, false, [0, 0, 0, 1]],
];

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const roadNodes = [];
const roadEdges = [];
const hubById = {};

const hubs = HUBS_RAW.map((h) => {
  const nodeId = `n_${h.id}`;
  roadNodes.push({ id: nodeId, lat: h.lat, lng: h.lng, label: h.name });
  const obj = {
    id: h.id,
    name: h.name,
    lgu: h.lgu,
    zone: h.zone,
    lat: h.lat,
    lng: h.lng,
    isCurrentBase: h.isCurrentBase,
    dryInScenarios: h.dry,
    nodeId,
  };
  hubById[h.id] = obj;
  return obj;
});

const barangays = BARANGAYS_RAW.map((b) => {
  const nodeId = `n_${b.id}`;
  roadNodes.push({ id: nodeId, lat: b.lat, lng: b.lng, label: b.name });
  const parentHub = hubById[b.hub];
  const distKm = Math.max(0.8, Number((haversineKm(b.lat, b.lng, parentHub.lat, parentHub.lng) * 1.25).toFixed(2)));
  roadEdges.push({
    id: `e_${b.id}_access`,
    from: parentHub.nodeId,
    to: nodeId,
    name: `${b.lgu} Local Access to ${b.name}`,
    lengthKm: distKm,
    baseSpeedKmh: b.zone === "upland_east" ? 34 : 36,
    isBridgeOrElevated: false,
    floodLevel: { normal: b.roadFl[0], yr5: b.roadFl[1], yr25: b.roadFl[2], yr100: b.roadFl[3] },
  });
  return {
    id: b.id,
    name: b.name,
    lgu: b.lgu,
    zone: b.zone,
    lat: b.lat,
    lng: b.lng,
    population: b.pop,
    nodeId,
    floodLevel: { normal: b.fl[0], yr5: b.fl[1], yr25: b.fl[2], yr100: b.fl[3] },
  };
});

BACKBONE_EDGES.forEach(([fromHub, toHub, name, speed, elevated, fl], idx) => {
  const h1 = hubById[fromHub];
  const h2 = hubById[toHub];
  const distKm = Math.max(1.5, Number((haversineKm(h1.lat, h1.lng, h2.lat, h2.lng) * 1.22).toFixed(2)));
  roadEdges.push({
    id: `e_backbone_${idx + 1}`,
    from: h1.nodeId,
    to: h2.nodeId,
    name,
    lengthKm: distKm,
    baseSpeedKmh: speed,
    isBridgeOrElevated: elevated,
    floodLevel: { normal: fl[0], yr5: fl[1], yr25: fl[2], yr100: fl[3] },
  });
});

// Prototype Bulacan flood footprint polygons approximating coastal/river basins
const floodZones = [
  // 5-year flood footprints (coastal & Pampanga River mouth)
  {
    id: "fz_5_coastal_west",
    name: "Hagonoy-Paombong-Calumpit Lowland Basin (5-yr)",
    scenario: "yr5",
    level: 2,
    coordinates: [
      [14.945, 120.720], [14.942, 120.785], [14.872, 120.805],
      [14.825, 120.825], [14.775, 120.820], [14.775, 120.700], [14.865, 120.700]
    ],
  },
  {
    id: "fz_5_obando_bulakan",
    name: "Obando-Meycauayan-Taliptip Tidal Zone (5-yr)",
    scenario: "yr5",
    level: 2,
    coordinates: [
      [14.780, 120.865], [14.775, 120.925], [14.742, 120.955],
      [14.695, 120.952], [14.695, 120.900], [14.745, 120.865]
    ],
  },
  // 25-year flood footprints (expanded lowland + Marilao/Bocaue/Malolos/Pulilan river corridors)
  {
    id: "fz_25_west_expanded",
    name: "Western Bulacan Pampanga River Floodplain (25-yr)",
    scenario: "yr25",
    level: 3,
    coordinates: [
      [14.955, 120.715], [14.948, 120.838], [14.892, 120.848],
      [14.842, 120.858], [14.770, 120.855], [14.770, 120.695], [14.875, 120.695]
    ],
  },
  {
    id: "fz_25_south_corridor",
    name: "Obando-Meycauayan-Marilao-Bocaue-Bulakan Floodplain (25-yr)",
    scenario: "yr25",
    level: 2,
    coordinates: [
      [14.825, 120.855], [14.820, 120.938], [14.772, 120.968],
      [14.732, 120.972], [14.692, 120.956], [14.692, 120.892], [14.755, 120.850]
    ],
  },
  {
    id: "fz_25_north_sanmiguel",
    name: "San Miguel-Baliwag Riverine Corridor (25-yr)",
    scenario: "yr25",
    level: 1,
    coordinates: [
      [15.175, 120.940], [15.175, 120.995], [15.125, 120.992], [15.125, 120.945]
    ],
  },
  // 100-year flood footprints (extreme province-wide lowland + central inundation)
  {
    id: "fz_100_mega_lowland",
    name: "Extreme 100-yr Western & Southern Bulacan Inundation",
    scenario: "yr100",
    level: 3,
    coordinates: [
      [14.968, 120.710], [14.965, 120.895], [14.895, 120.915],
      [14.835, 120.948], [14.770, 120.978], [14.725, 120.978],
      [14.690, 120.960], [14.690, 120.885], [14.765, 120.830],
      [14.770, 120.690], [14.885, 120.690]
    ],
  },
  {
    id: "fz_100_north_plain",
    name: "Extreme 100-yr San Miguel-San Ildefonso River Plain",
    scenario: "yr100",
    level: 2,
    coordinates: [
      [15.182, 120.930], [15.182, 121.005], [15.035, 120.975], [15.035, 120.920]
    ],
  },
];

// Calibrated multinomial logistic regression weights (prototype coefficients matching scikit-learn export schema)
// Features: [west24h_mm, south24h_mm, north24h_mm, province72h_mm]
const mlModel = {
  featureNames: ["west24h_mm", "south24h_mm", "north24h_mm", "province72h_mm"],
  classes: ["normal", "yr5", "yr25"],
  means: [65.0, 60.0, 55.0, 145.0],
  stds: [55.0, 50.0, 48.0, 120.0],
  coef: [
    [-1.45, -1.25, -0.85, -1.60], // normal: high probability when rainfall is low
    [0.35, 0.30, 0.25, 0.40],     // yr5: moderate rainfall
    [1.10, 0.95, 0.60, 1.20],     // yr25: heavy 24h + 72h antecedent rainfall
  ],
  intercept: [-0.35, 0.75, -0.40],
  note: "Prototype logistic regression weights calibrated to PAGASA/NOAH rainfall scales. Phase 2 replaces these with cross-validated scikit-learn weights trained on historical Bulacan flood records.",
};

const totalPopulation = barangays.reduce((sum, b) => sum + b.population, 0);

const dataset = {
  meta: {
    version: "0.1-prototype",
    isPrototype: true,
    province: "Bulacan",
    totalPopulation,
    generatedAt: "2026-11-29",
    note: "PROTOTYPE DATA: Real Bulacan LGU coordinates and approximate PSA 2020 population scale; synthetic/approximate flood polygons, road graph, and ML weights for Phase 1 UI and solver validation only. Replace via Python NOAH+OSM+PSA pipeline in Phase 2.",
  },
  hubs,
  barangays,
  roadNodes,
  roadEdges,
  floodZones,
  mlModel,
};

const outDir = path.resolve("c:/Users/XxotickSXC/Desktop/Thesis/agap/agap-web/public/data");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, "bulacan_prototype.json");
fs.writeFileSync(outFile, JSON.stringify(dataset, null, 2), "utf-8");
console.log(`Generated ${outFile}: ${hubs.length} hubs, ${barangays.length} barangays, ${roadEdges.length} edges, pop=${totalPopulation}`);
