import express from 'express';

export function createSolarRouter(sqliteDb, db) {
  const router = express.Router();
  router.get('/installations', (req, res) => {
    res.json({
      ok: true,
      installations: [
        {
          id: 'sol-1',
          client: 'Crescent Textile Mill',
          capacityKw: 250,
          panelsCount: 460,
          inverter: 'Huawei SUN2000-100KTL',
          generationTodayKwh: 1120.5,
          status: 'GENERATING'
        },
        {
          id: 'sol-2',
          client: 'Al-Noor Cold Storage',
          capacityKw: 120,
          panelsCount: 220,
          inverter: 'Sungrow SG110CX',
          generationTodayKwh: 540.2,
          status: 'GENERATING'
        }
      ]
    });
  });
  return router;
}
