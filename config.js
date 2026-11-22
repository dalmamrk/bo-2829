window.BONO_CONFIG = {
  // Incolla qui l'ID (parametro ?mid=...) della tua mappa Google My Maps per attivare il tab "Google My Maps".
  // Se lasciato vuoto "", l'interfaccia mostra in modo pulito la sola mappa Leaflet avanzata senza controlli rotti.
  googleMyMapsId: "",

  // Parametri temporali (in formato HH:MM, usati in minuti interi — indipendenti dal fuso orario)
  defaultStartTime: "11:30",
  minStartTime: "10:30",
  maxStartTime: "13:30",
  startStepMinutes: 5,

  defaultSanLucaStopMin: 20,        // Opzioni UI: 10, 20, 35 minuti
  sanLucaClimbMinutes: 71,          // Piazza Maggiore -> San Luca (~4,9 km, +215 m) al passo reale: 5,5 km/h in piano (Strava 21/11: 28,7 km in 5h12m) + salita

  sunsetTime: "16:40",              // Tramonto 28 Nov 2026 a Bologna
  civilTwilightTime: "17:12",       // Crepuscolo civile (limite luce naturale)
  safeLightBufferMin: 60,           // >= 60 min prima del tramonto = verde
  warnLightBufferMin: 20            // 20-59 min = ambra; < 20 min = rosso
};
