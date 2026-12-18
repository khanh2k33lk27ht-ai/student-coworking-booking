import { AppError } from '../../http/respond.js';
/** @typedef {{id:number,role:'STUDENT'|'ADMIN',isActive:true}} Actor */
/** @typedef {{seatId:number,slotId:number,date:string}} CreateBookingInput */
/** @typedef {{spaceId:number,date:string,slotId:number}} AvailabilityInput */
/** @typedef {{bookingId?:number,code?:string,action:string,reason?:string}} TransitionCommand */
/** @typedef {{now?:Date,tx?:import('pg').PoolClient}} InternalOptions */
const pending=(name)=>{throw new AppError(501,'NOT_IMPLEMENTED','BookingService chưa triển khai',{function:name});};
/** TV4 owns implementation. No actor ID accepted from untrusted request body. */
/** @param {CreateBookingInput} input @param {Actor} actor @param {InternalOptions} options */
export async function createBooking(input,actor,options={}){return pending('createBooking');}
/** @param {AvailabilityInput} input @param {Actor} actor @param {InternalOptions} options */
export async function getAvailability(input,actor,options={}){return pending('getAvailability');}
/** Exactly one bookingId/code; code for CHECK_IN / CHECK_OUT; system actions internal only.
 * @param {TransitionCommand} command @param {Actor|null} actor @param {InternalOptions} options
 */
export async function transitionBooking(command,actor,options={}){return pending('transitionBooking');}
/** TV6 calls scheduler every 60s; TV4 implements using transitionBooking, before relevant reads.
 * @param {{now?:Date}} options */
export async function syncDueBookings(options={}){return pending('syncDueBookings');}
