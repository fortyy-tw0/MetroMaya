import { NotFound } from '../errors';
import { BusinessSize } from '../models/BusinessSize';
import { FoodIndustry } from '../models/FoodIndustry';
import { HealthcareIndustry } from '../models/HealthcareIndustry';
import type { Industry } from '../models/Industry';
import { InspectionVisitService } from '../models/InspectionVisitService';
import { ManufacturingIndustry } from '../models/ManufacturingIndustry';
import { NewPermitService } from '../models/NewPermitService';
import { Office } from '../models/Office';
import type { PermitService } from '../models/PermitService';
import { ProfessionalServicesIndustry } from '../models/ProfessionalServicesIndustry';
import { RenewalService } from '../models/RenewalService';
import { RetailIndustry } from '../models/RetailIndustry';

// One business permits office per Metro Manila city (and Pateros), at its city/municipal hall.
// Addresses come from the cities' own sites, DILG-NCR and news reports (Nov 2026); the id matches the front
// end's city id (NCR_CITIES in src/client/common.js). The last number, places per time slot, is a sample value.
const OFFICES: [id: string, name: string, address: string, capacityPerSlot: number][] = [
  ['caloocan', 'Caloocan Business Permits and Licensing Office',
    'Caloocan City Hall, 8th Avenue cor. 8th Street, Grace Park East, Caloocan City', 4],
  ['las-pinas', 'Las Piñas Business Permits and Licensing Office',
    'Las Piñas City Hall Compound, Alabang–Zapote Road, Pamplona Tres, Las Piñas City', 4],
  ['makati', 'Makati Business Permits Office',
    'Ground Floor, Makati City Hall Main Building II, J.P. Rizal Street, Poblacion, Makati City 1200', 4],
  ['malabon', 'Malabon Business Permit and Licensing Office',
    '3rd Floor, Malabon City Hall, F. Sevilla Boulevard, San Agustin, Malabon City', 3],
  ['mandaluyong', 'Mandaluyong Business Permits and Licensing Department',
    'Mandaluyong City Hall, Maysilo Circle, Plainview, Mandaluyong City', 4],
  ['manila', 'Manila Bureau of Permits',
    'Manila City Hall, Antonio Villegas Street, Ermita, Manila 1000', 4],
  ['marikina', 'Marikina Business Permits and Licensing Office',
    'Marikina City Hall, Shoe Avenue, Santa Elena, Marikina City 1800', 3],
  ['muntinlupa', 'Muntinlupa Business Permits and Licensing Office',
    'Muntinlupa City Hall Compound, Putatan, Muntinlupa City', 3],
  ['navotas', 'Navotas Business Permits and Licensing Office',
    'Navotas City Hall, M. Naval Street, Sipac-Almacen, Navotas City 1485', 3],
  ['paranaque', 'Parañaque Business Permits and Licensing Office',
    'Parañaque City Hall, San Antonio Avenue, San Antonio, Parañaque City', 4],
  ['pasay', 'Pasay Business Permits and Licensing Office',
    'Pasay City Hall, F.B. Harrison Street, Pasay City', 4],
  ['pasig', 'Pasig Business Permits and Licensing Office',
    'Pasig Temporary City Hall, Eulogio Amang Rodriguez Avenue, Rosario, Pasig City', 4],
  ['pateros', 'Pateros Business Permits and Licensing Office',
    'Pateros Municipal Hall, G. de Borja Street, Aguho, Pateros', 2],
  ['quezon-city', 'Quezon City Business Permits and Licensing Department',
    'Ground Floor, Civic Center Building A, Quezon City Hall Compound, Elliptical Road, Central, Diliman, Quezon City 1100', 4],
  ['san-juan', 'San Juan Business Permits and Licensing Office',
    'San Juan City Hall (City Government Center), Pinaglabanan Street, San Juan City', 3],
  ['taguig', 'Taguig Business Permits and Licensing Office',
    'Taguig City Hall Compound, General Luna Street, Tuktukan, Taguig City', 4],
  ['valenzuela', 'Valenzuela Business Permits and Licensing Office',
    '3rd Floor, Bulwagang Geronimo Angeles (Finance Center), Valenzuela City Government Complex, MacArthur Highway, Karuhatan, Valenzuela City', 4],
];

/** Holds the services, industries and offices. */
export class Catalog {
  readonly services: readonly PermitService[] = [new NewPermitService(), new RenewalService(), new InspectionVisitService()];
  readonly industries: readonly Industry[] = [
    new RetailIndustry(), new FoodIndustry(), new ManufacturingIndustry(), new ProfessionalServicesIndustry(), new HealthcareIndustry(),
  ];
  readonly offices: readonly Office[] = OFFICES.map(([id, name, address, capacity]) => new Office(id, name, address, capacity,
    this.services.map((s) => s.id), BusinessSize.values().map((s) => s.id)));

  service(id: string | null | undefined): PermitService { return find(this.services, id, 'That service does not exist.'); }
  industry(id: string | null | undefined): Industry { return find(this.industries, id, 'That type of business does not exist.'); }
  office(id: string | null | undefined): Office { return find(this.offices, id, 'That office does not exist.'); }
}

function find<T extends { id: string }>(items: readonly T[], id: string | null | undefined, missing: string): T {
  const item = items.find((i) => i.id === id);
  if (!item) throw new NotFound(missing);
  return item;
}
