// Generated from openapi.json. Run npm run contract:generate after contract review.
export const operations = {
  "health": {
    "method": "GET",
    "path": "/health",
    "module": "system",
    "owner": "TV1",
    "roles": [
      "PUBLIC"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "dbHealth": {
    "method": "GET",
    "path": "/health/db",
    "module": "system",
    "owner": "TV1",
    "roles": [
      "PUBLIC"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "register": {
    "method": "POST",
    "path": "/auth/register",
    "module": "accounts",
    "owner": "TV1",
    "roles": [
      "PUBLIC"
    ],
    "bodyRequired": true,
    "successStatus": 201
  },
  "login": {
    "method": "POST",
    "path": "/auth/login",
    "module": "accounts",
    "owner": "TV1",
    "roles": [
      "PUBLIC"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "logout": {
    "method": "POST",
    "path": "/auth/logout",
    "module": "accounts",
    "owner": "TV1",
    "roles": [
      "STUDENT",
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "getMe": {
    "method": "GET",
    "path": "/me",
    "module": "accounts",
    "owner": "TV1",
    "roles": [
      "STUDENT",
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "patchMe": {
    "method": "PATCH",
    "path": "/me",
    "module": "accounts",
    "owner": "TV1",
    "roles": [
      "STUDENT",
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "changePassword": {
    "method": "PATCH",
    "path": "/me/password",
    "module": "accounts",
    "owner": "TV1",
    "roles": [
      "STUDENT",
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "adminListUsers": {
    "method": "GET",
    "path": "/admin/users",
    "module": "accounts",
    "owner": "TV1",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "adminSetUserStatus": {
    "method": "PATCH",
    "path": "/admin/users/{id}/status",
    "module": "accounts",
    "owner": "TV1",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "adminListSpaces": {
    "method": "GET",
    "path": "/admin/spaces",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "adminCreateSpace": {
    "method": "POST",
    "path": "/admin/spaces",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 201
  },
  "adminPatchSpace": {
    "method": "PATCH",
    "path": "/admin/spaces/{id}",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "adminGetResources": {
    "method": "GET",
    "path": "/admin/spaces/{id}/resources",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "adminCreateDesk": {
    "method": "POST",
    "path": "/admin/desks",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 201
  },
  "adminPatchDesk": {
    "method": "PATCH",
    "path": "/admin/desks/{id}",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "adminCreateSeat": {
    "method": "POST",
    "path": "/admin/seats",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 201
  },
  "adminPatchSeat": {
    "method": "PATCH",
    "path": "/admin/seats/{id}",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "adminListAmenities": {
    "method": "GET",
    "path": "/admin/amenities",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "adminCreateAmenity": {
    "method": "POST",
    "path": "/admin/amenities",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 201
  },
  "adminPatchAmenity": {
    "method": "PATCH",
    "path": "/admin/amenities/{id}",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "adminPutSlots": {
    "method": "PUT",
    "path": "/admin/spaces/{id}/slots",
    "module": "resources",
    "owner": "TV2",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "listSpaces": {
    "method": "GET",
    "path": "/spaces",
    "module": "discovery",
    "owner": "TV3",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "getSpace": {
    "method": "GET",
    "path": "/spaces/{id}",
    "module": "discovery",
    "owner": "TV3",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "getAvailability": {
    "method": "GET",
    "path": "/spaces/{id}/availability",
    "module": "discovery",
    "owner": "TV3",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "createBooking": {
    "method": "POST",
    "path": "/bookings",
    "module": "booking",
    "owner": "TV4",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": true,
    "successStatus": 201
  },
  "listMyBookings": {
    "method": "GET",
    "path": "/me/bookings",
    "module": "booking-management",
    "owner": "TV5",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "getMyBooking": {
    "method": "GET",
    "path": "/me/bookings/{id}",
    "module": "booking-management",
    "owner": "TV5",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "cancelMyBooking": {
    "method": "POST",
    "path": "/me/bookings/{id}/cancel",
    "module": "booking-management",
    "owner": "TV5",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "adminListBookings": {
    "method": "GET",
    "path": "/admin/bookings",
    "module": "booking-management",
    "owner": "TV5",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "approveBooking": {
    "method": "POST",
    "path": "/admin/bookings/{id}/approve",
    "module": "booking-management",
    "owner": "TV5",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "rejectBooking": {
    "method": "POST",
    "path": "/admin/bookings/{id}/reject",
    "module": "booking-management",
    "owner": "TV5",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "checkIn": {
    "method": "POST",
    "path": "/admin/check-in",
    "module": "check-in-out",
    "owner": "TV6",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "checkOut": {
    "method": "POST",
    "path": "/admin/check-out",
    "module": "check-in-out",
    "owner": "TV6",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "listMaintenance": {
    "method": "GET",
    "path": "/admin/maintenance",
    "module": "operations",
    "owner": "TV7",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "createMaintenance": {
    "method": "POST",
    "path": "/admin/maintenance",
    "module": "operations",
    "owner": "TV7",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 201
  },
  "previewMaintenance": {
    "method": "GET",
    "path": "/admin/maintenance/impact",
    "module": "operations",
    "owner": "TV7",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "releaseMaintenance": {
    "method": "PATCH",
    "path": "/admin/maintenance/{id}/release",
    "module": "operations",
    "owner": "TV7",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "createViolation": {
    "method": "POST",
    "path": "/me/violations",
    "module": "operations",
    "owner": "TV7",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": true,
    "successStatus": 201
  },
  "listViolations": {
    "method": "GET",
    "path": "/admin/violations",
    "module": "operations",
    "owner": "TV7",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "resolveViolation": {
    "method": "PATCH",
    "path": "/admin/violations/{id}",
    "module": "operations",
    "owner": "TV7",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": true,
    "successStatus": 200
  },
  "getStats": {
    "method": "GET",
    "path": "/admin/stats",
    "module": "dashboard",
    "owner": "TV8",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "joinWaitlist": {
    "method": "POST",
    "path": "/waitlists",
    "module": "waitlist",
    "owner": "NV02",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": true,
    "successStatus": 201
  },
  "myWaitlists": {
    "method": "GET",
    "path": "/waitlists/me",
    "module": "waitlist",
    "owner": "NV02",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "cancelWaitlist": {
    "method": "POST",
    "path": "/waitlists/{id}/cancel",
    "module": "waitlist",
    "owner": "NV02",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "acceptOffer": {
    "method": "POST",
    "path": "/waitlist-offers/{id}/accept",
    "module": "waitlist",
    "owner": "NV02",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "declineOffer": {
    "method": "POST",
    "path": "/waitlist-offers/{id}/decline",
    "module": "waitlist",
    "owner": "NV02",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "adminWaitlists": {
    "method": "GET",
    "path": "/admin/waitlists",
    "module": "waitlist",
    "owner": "NV02",
    "roles": [
      "ADMIN"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "notifications": {
    "method": "GET",
    "path": "/notifications",
    "module": "waitlist",
    "owner": "NV02",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  },
  "readNotification": {
    "method": "PATCH",
    "path": "/notifications/{id}/read",
    "module": "waitlist",
    "owner": "NV02",
    "roles": [
      "STUDENT"
    ],
    "bodyRequired": false,
    "successStatus": 200
  }
};
export function resolveOperation(id, pathParams={}, query={}) {
  const op=operations[id]; if (!op) throw new Error('Unknown operationId: '+id);
  const path=op.path.replace(/\{([^}]+)\}/g,(_,key)=>{
    const value=pathParams[key]; if (value===undefined || value===null || value==='') throw new Error('Missing path parameter: '+key);
    return encodeURIComponent(String(value));
  });
  const search=new URLSearchParams();
  for (const [key,value] of Object.entries(query)) {
    if (value!==undefined && value!==null && value!=='') search.set(key,String(value));
  }
  return {...op,path:path+(search.size?'?'+search.toString():'')};
}
