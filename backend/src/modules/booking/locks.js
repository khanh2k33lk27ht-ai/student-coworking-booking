/** All callers: lock spaces (ascending ID), seats (ascending ID), users (ascending ID), then bookings,
 * waitlists, offers and booking_slots (each in ascending ID order).
 * Caller must use one transaction and re-read current state after locking.
 * Resource changes that affect many seats use the same seat lock order.
 */
const ids=(values)=>[...new Set(values)].sort((a,b)=>a-b);
async function lockRows(tx,table,values){
 const ordered=ids(values);
 if (!ordered.every(id=>Number.isSafeInteger(id)&&id>0)) throw new TypeError('Invalid lock id');
 if (!ordered.length) return [];
 const result=await tx.query('SELECT id FROM '+table+' WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE',[ordered]);
 return result.rows;
}
export const lockSpaces=(tx,spaceIds)=>lockRows(tx,'spaces',spaceIds);
export const lockSeats=(tx,seatIds)=>lockRows(tx,'seats',seatIds);
export const lockUsers=(tx,userIds)=>lockRows(tx,'users',userIds);
export const lockBookings=(tx,bookingIds)=>lockRows(tx,'bookings',bookingIds);
export const lockWaitlists=(tx,values)=>lockRows(tx,'waitlists',values);
export const lockOffers=(tx,values)=>lockRows(tx,'waitlist_offers',values);
export const lockSlots=(tx,values)=>lockRows(tx,'booking_slots',values);
