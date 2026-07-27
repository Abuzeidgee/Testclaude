/**
 * FABDEM (Forest And Buildings removed Copernicus DEM) — clip & export for an AOI
 * -----------------------------------------------------------------------------
 * Source : GEE Community Catalog — https://gee-community-catalog.org/projects/fabdem/
 * Asset  : projects/sat-io/open-datasets/FABDEM   (ImageCollection of 1x1 degree tiles)
 * Band   : 'b1'  (elevation, metres above EGM2008 geoid)
 * Res    : 1 arc-second (~30 m at the equator)
 * License: CC BY-NC-SA 4.0 — non-commercial use only.
 *          Cite: Hawker et al. (2022), Environ. Res. Lett. 17, 024016.
 *
 * Paste into the Earth Engine Code Editor (https://code.earthengine.google.com/).
 */

// ---------------------------------------------------------------------------
// 1. User settings
// ---------------------------------------------------------------------------
var AOI_ASSET   = 'projects/ee-abuzeid/assets/Test_DEM_glofasact';
var FABDEM_ID   = 'projects/sat-io/open-datasets/FABDEM';

var EXPORT_NAME = 'FABDEM_Test_DEM_glofasact';
var DRIVE_FOLDER = 'GEE_exports';   // created in your Google Drive if missing
var EXPORT_CRS  = 'EPSG:4326';      // use e.g. 'EPSG:32636' (UTM) for metric grids
var EXPORT_SCALE = 30;              // metres; ~native resolution of FABDEM

// Buffer the AOI (metres) so hydrological work isn't cut off at the edge.
// Set to 0 for an exact clip.
var BUFFER_M = 0;

// ---------------------------------------------------------------------------
// 2. Load the AOI
// ---------------------------------------------------------------------------
// Works whether the uploaded asset is a shapefile/table (FeatureCollection).
// If your asset is a single Feature or a Geometry, see the note at the bottom.
var aoi = ee.FeatureCollection(AOI_ASSET);

var region = aoi.geometry();
if (BUFFER_M > 0) {
  region = region.buffer(BUFFER_M);
}
// bounds() gives a clean rectangular export footprint; swap for `region`
// if you want the export restricted to the exact polygon extent.
var exportRegion = region.bounds();

print('AOI feature count:', aoi.size());
print('AOI area (km2):', region.area(1).divide(1e6));
print('AOI bounds:', exportRegion);

// ---------------------------------------------------------------------------
// 3. Build the FABDEM mosaic over the AOI
// ---------------------------------------------------------------------------
var fabdemCol = ee.ImageCollection(FABDEM_ID).filterBounds(region);
print('FABDEM tiles intersecting AOI:', fabdemCol.size());

// mosaic() drops the projection, so re-attach it — this is required for any
// terrain algorithm (slope/hillshade) and for reduceRegion to know the scale.
var fabdem = fabdemCol
  .mosaic()
  .setDefaultProjection('EPSG:4326', null, EXPORT_SCALE)
  .rename('elevation')
  .clip(region);

// ---------------------------------------------------------------------------
// 4. Quick QA: statistics + display
// ---------------------------------------------------------------------------
var stats = fabdem.reduceRegion({
  reducer: ee.Reducer.minMax().combine({
    reducer2: ee.Reducer.mean(),
    sharedInputs: true
  }),
  geometry: region,
  scale: EXPORT_SCALE,
  maxPixels: 1e13,
  bestEffort: true
});
print('Elevation stats (m):', stats);

var demVis = {
  min: 0,
  max: 500,
  palette: ['006633', 'E5FFCC', '662A00', 'D8D8D8', 'F5F5F5']
};

Map.centerObject(aoi, 10);
Map.addLayer(fabdem, demVis, 'FABDEM elevation');
Map.addLayer(ee.Terrain.hillshade(fabdem), {min: 0, max: 255}, 'Hillshade', false);
Map.addLayer(aoi.style({color: 'red', fillColor: '00000000', width: 2}), {}, 'AOI');

// ---------------------------------------------------------------------------
// 5. Export
// ---------------------------------------------------------------------------
// (a) GeoTIFF to Google Drive — run the task from the "Tasks" tab.
Export.image.toDrive({
  image: fabdem.toFloat(),          // keep sub-metre vertical precision
  description: EXPORT_NAME,
  folder: DRIVE_FOLDER,
  fileNamePrefix: EXPORT_NAME,
  region: exportRegion,
  scale: EXPORT_SCALE,
  crs: EXPORT_CRS,
  maxPixels: 1e13,
  fileFormat: 'GeoTIFF',
  formatOptions: {cloudOptimized: true}
});

// (b) Optional: keep a copy as an Earth Engine asset for further processing.
//     Uncomment and adjust the assetId.
/*
Export.image.toAsset({
  image: fabdem.toFloat(),
  description: EXPORT_NAME + '_asset',
  assetId: 'projects/ee-abuzeid/assets/' + EXPORT_NAME,
  region: exportRegion,
  scale: EXPORT_SCALE,
  crs: EXPORT_CRS,
  maxPixels: 1e13
});
*/

// (c) Small AOIs only (< ~32 MB): direct download link printed to the console.
//     Comment out if the AOI is large — it will throw a size error.
print('Direct download URL (small AOIs only):', fabdem.getDownloadURL({
  name: EXPORT_NAME,
  region: exportRegion,
  scale: EXPORT_SCALE,
  crs: EXPORT_CRS,
  filePerBand: false,
  format: 'GEO_TIFF'
}));

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------
// * If the asset is an Image rather than a table, replace step 2 with:
//       var aoi = ee.Image(AOI_ASSET);
//       var region = aoi.geometry();
// * FABDEM heights are relative to the EGM2008 geoid. If your GloFAS / hydraulic
//   workflow expects ellipsoidal heights, apply a geoid correction downstream.
// * For hydrological conditioning, export with BUFFER_M > 0 so the catchment
//   isn't truncated at the AOI boundary.
// * Exports over very large AOIs may hit Drive file-size limits; EE will split
//   the output into multiple tiled GeoTIFFs automatically.
