import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import yaml from 'js-yaml';

// File paths
const schoyenDataPath = './inspection/Sch_yen_Collection_Oslo_Norway.json';
const fribergConfigPath = './config/friberg-cdli-items.yml';
const materialsConfigPath = './config/materials.yml';
const outputPath = './inspection/friberg-items.json';

try {
  console.log('Loading Schøyen collection data...');
  const schoyenData = JSON.parse(readFileSync(schoyenDataPath, 'utf8'));
  console.log(`Total Schøyen items: ${schoyenData.length}`);

  console.log('Loading Friberg YAML configuration...');
  const fribergConfig = yaml.load(readFileSync(fribergConfigPath, 'utf8'));
  const fribergMuseumNumbers = fribergConfig.items.map(item => item.museum_number);
  console.log(`Friberg museum numbers to filter: ${fribergMuseumNumbers.length}`);
  console.log('Museum numbers:', fribergMuseumNumbers);

  console.log('Loading materials YAML configuration...');
  const materialsConfig = yaml.load(readFileSync(materialsConfigPath, 'utf8'));
  const materialLookup = {};
  materialsConfig.entries.forEach(entry => {
    materialLookup[entry.cdli_designation] = entry.wikidata_id;
  });
  console.log(`Materials lookup entries loaded: ${Object.keys(materialLookup).length}`);

  console.log('Filtering and enhancing items...');
  const fribergItems = schoyenData
    .filter(item => fribergMuseumNumbers.includes(item.museum_no))
    .map(item => {
      // Find the corresponding config entry for this item
      const configEntry = fribergConfig.items.find(config => config.museum_number === item.museum_no);
      
      // Process materials with lookup
      const processedMaterials = item.materials.map(materialEntry => {
        const materialName = materialEntry.material.material;
        const wikidataId = materialLookup[materialName];
        
        return {
          relation: wikidataId || 'unidentified'
        };
      });
      
      // Enhance the item with Wikidata properties
      return {
            label_en: {
                value: item.designation
            },
            description_en: {
                value: 'Babylonian cuneiform clay tablet'
            },
            instance_of: {
                relation: 'Q66018222'
            },
            collection: {
                relation: 'Q2380144',
            },
            inventory_number: {
                value: item.museum_no
            },
            described_by_source: {
                relation: 'Q136490190',
                pages: configEntry ? configEntry.friberg_pages : null
            },
            described_at_URL: {
                value: `https://cdli.earth/artifacts/${item.id}`,
                language_of_work_or_name: 'English'
            },
            materials: processedMaterials
      };
    });

  console.log(`Found ${fribergItems.length} matching items`);

  // Log the found items for verification
  if (fribergItems.length > 0) {
    console.log('\nMatched and enhanced items:');
    fribergItems.forEach(item => {
      console.log(`- ${item.museum_no}: ${item.designation || 'No designation'} (pages: ${item.wikidata_described_by_source_pages})`);
    });
  } else {
    console.log('\nNo matching items found. Available museum numbers in first 10 items:');
    schoyenData.slice(0, 10).forEach(item => {
      console.log(`- ${item.museum_no}`);
    });
  }

  // Create output directory and save filtered items
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, JSON.stringify(fribergItems, null, 2));

  console.log(`\nFiltered items saved to: ${outputPath}`);
  console.log(`Total Friberg items saved: ${fribergItems.length}`);

} catch (error) {
  console.error('Error occurred:', error.message);
  console.error('Full error:', error);
}