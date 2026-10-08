// Google Maps JS API shapes, as the Geocoder and PlacesService pass them to
// their callbacks: arrays of result objects with LatLng objects whose lat()
// and lng() are functions. Postcodes are parameters: nothing is hardcoded.
export const latLng = (lat, lng) => ({ lat: () => lat, lng: () => lng });

/** A GeocoderResult. `parts` are [long_name, type] pairs. */
export function geocoderResult({ formatted, types, parts = [], lat = 55.94, lng = -4.76 }) {
  return {
    formatted_address: formatted,
    types,
    place_id: `geo_${formatted.replace(/\W+/g, "_")}`,
    address_components: parts.map(([long_name, type]) => ({ long_name, short_name: long_name, types: [type] })),
    geometry: { location: latLng(lat, lng), location_type: "APPROXIMATE" },
  };
}

/** The postcode level result Google gives for a postcode search. */
export const postcodeResult = (postcode, town) =>
  geocoderResult({ formatted: `${town} ${postcode}, UK`, types: ["postal_code"], parts: [[postcode, "postal_code"], [town, "postal_town"], ["United Kingdom", "country"]] });

/** A street address result (reverse geocoding). */
export const streetResult = (number, street, town, postcode) =>
  geocoderResult({ formatted: `${number} ${street}, ${town} ${postcode}, UK`, types: ["street_address"], parts: [[number, "street_number"], [street, "route"], [town, "postal_town"], [postcode, "postal_code"], ["United Kingdom", "country"]] });

/** A nearby Places result. */
export const placeResult = (name, vicinity, id, lat = 55.941, lng = -4.761) => ({ place_id: id, name, vicinity, types: ["store", "point_of_interest"], geometry: { location: latLng(lat, lng) } });
