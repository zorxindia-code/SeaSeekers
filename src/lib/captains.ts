// Captains: made on the Captains page of the admin panel and picked in the form of a service.
// Shared by the API, the admin panel and the website (which shows only the name).

export type CaptainRow = { id: string; name: string; phone: string; sortOrder: number };
