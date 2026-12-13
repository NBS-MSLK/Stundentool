import {AccessError} from './api-access';
import {field} from './forum';
import {isFundingStatus, isProjectStatus, isWorkshopStatus, normalizeDate, requireOptionalNumber} from './vorstand-categories';

// Gemeinsame Validierung für die Förderprogramme-Routen (nur im API-Kontext
// nutzen: importiert next/server über api-access).
export function optionalNumber(value: unknown, label: string, integer = false): number | null {
 try { return requireOptionalNumber(value, label, integer); }
 catch { throw new AccessError(400, `Bitte ${label} als Zahl angeben.`); }
}

export function programData(body: Record<string, unknown>, partial: boolean) {
 const data: Record<string, unknown> = {};
 if (!partial || body.title !== undefined) data.title = field(body.title, 160, true);
 if (body.funder !== undefined) data.funder = field(body.funder, 160);
 if (body.description !== undefined) data.description = field(body.description, 5000);
 if (body.status !== undefined) {
  if (!isFundingStatus(body.status)) throw new AccessError(400, 'Bitte einen gültigen Status wählen.');
  data.status = body.status;
 }
 if (body.amount !== undefined) data.amount = optionalNumber(body.amount, 'die Fördersumme');
 if (body.deadline !== undefined) {
  const empty = body.deadline === null || body.deadline === '';
  const date = empty ? null : normalizeDate(body.deadline);
  if (!empty && !date) throw new AccessError(400, 'Bitte ein gültiges Datum (Jahr-Monat-Tag) angeben.');
  data.deadline = date;
 }
 return data;
 }

 export function projectData(body: Record<string, unknown>, partial: boolean) {
 const data: Record<string, unknown> = {};
 if (!partial || body.title !== undefined) data.title = field(body.title, 160, true);
 if (body.description !== undefined) data.description = field(body.description, 5000);
 if (body.status !== undefined) {
 if (!isProjectStatus(body.status)) throw new AccessError(400, 'Bitte einen gültigen Status wählen.');
 data.status = body.status;
 }
 if (body.budget !== undefined) data.budget = optionalNumber(body.budget, 'das Budget');
 if (body.responsible !== undefined) data.responsible = field(body.responsible, 160);
 if (body.deadline !== undefined) {
 const empty = body.deadline === null || body.deadline === '';
 const date = empty ? null : normalizeDate(body.deadline);
 if (!empty && !date) throw new AccessError(400, 'Bitte ein gültiges Datum (Jahr-Monat-Tag) angeben.');
 data.deadline = date;
 }
 if (body.notes !== undefined) data.notes = field(body.notes, 5000);
 return data;
 }

 function workshopDate(value: unknown): string {
 if (value === undefined || value === null || value === '') return '';
 const date = normalizeDate(value);
 if (!date) throw new AccessError(400, 'Bitte ein gültiges Datum (Jahr-Monat-Tag) angeben.');
 return date;
 }

 export function workshopData(body: Record<string, unknown>, partial: boolean) {
 const data: Record<string, unknown> = {};
 if (!partial || body.title !== undefined) data.title = field(body.title, 160, true);
 if (body.description !== undefined) data.description = field(body.description, 5000);
 if (body.status !== undefined) {
 if (!isWorkshopStatus(body.status)) throw new AccessError(400, 'Bitte einen gültigen Status wählen.');
 data.status = body.status;
 }
 if (body.dateProposed !== undefined) data.dateProposed = workshopDate(body.dateProposed);
 if (body.dateConfirmed !== undefined) data.dateConfirmed = workshopDate(body.dateConfirmed);
 if (body.location !== undefined) data.location = field(body.location, 160);
 if (body.leader !== undefined) data.leader = field(body.leader, 160);
 if (body.capacity !== undefined) data.capacity = optionalNumber(body.capacity, 'die Teilnehmerzahl', true);
 if (body.costEstimate !== undefined) data.costEstimate = optionalNumber(body.costEstimate, 'die Kostenschätzung');
 if (body.fundingProgramId !== undefined) data.fundingProgramId = null; // nachgeprüft unten
 return data;
 }