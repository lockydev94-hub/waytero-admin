// ============================================================
// CUSTOMER CARE — CAB PRICE PANEL (advanced)
//
// The agent's pre-booking screen: what the branch can actually put on
// the road (cabs + partners per category), the rate-card packages the
// city sells, and a server quote — then one click carries the whole
// trip into the cab booking desk.
//
// Price structure, as the backend prices it:
//   • PACKAGE  — a rate-card row per vehicle class and rental type
//                (Local / Outstation / Daily) with included hours + km,
//                extra-hour and extra-km overflow, driver allowance and
//                a midnight charge. This is what the booking desk
//                sells by default.
//   • PER_KM   — base fare + per-km × billable km + driver allowance
//                + night charge + toll, from the city sheet.
// The panel quotes with whichever the selected class has on the card,
// and says so when it has to fall back to distance pricing.
// ============================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert, Box, Button, Chip, CircularProgress, Divider, FormControl,
  FormControlLabel, Grid, InputLabel, MenuItem, Paper, Select, Stack,
  Switch, TextField, ToggleButton, ToggleButtonGroup, Typography,
  alpha, useTheme,
} from "@mui/material";
import {
  BookOnline, DirectionsCar, HeadsetMic, LocalOffer, PeopleAlt,
  Refresh, Route, Verified, Warning,
} from "@mui/icons-material";
import { format } from "date-fns";

import {
  customerCareService, CabBookingMeta, CabBookingQuote, FleetVehicle,
  RentalRateCard, RentalQuote, RateClass, RatePackage,
} from "../../../services/customerCare.service";
import { apiErrorMessage } from "../../../utils/apiError";
import LocationAutocomplete from "./LocationAutocomplete";
import { useGoogleMaps } from "./maps";

/** Everything the booking desk needs to open on the same trip. */
export interface CabBookingPrefill {
  city_id: number;
  trip_type: string;
  pricing_mode: "PACKAGE" | "PER_KM";
  vehicle_category_id: number | null;
  vehicle_class: string | null;
  rental_type: string | null;
  hours: number | null;
  km: number | null;
  days: number;
  returned_after_midnight: boolean;
  pickup: { address: string; lat: number | null; lng: number | null };
  drop: { address: string; lat: number | null; lng: number | null };
  pickup_datetime: string | null;
  return_datetime: string | null;
}

interface Props {
  customerId: number;
  onBook: (prefill: CabBookingPrefill) => void;
  onIssue: () => void;
}

interface Loc { address: string; lat: number | null; lng: number | null }
const EMPTY_LOC: Loc = { address: "", lat: null, lng: null };

const num = (v: number | string | null | undefined) => Number(v ?? 0);
const money = (v: number | string | null | undefined) =>
  `₹${num(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const localDateTime = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm");

const RENTAL_TYPES = [
  { value: "LOCAL", label: "Local", desc: "Same-city, fixed hours + km" },
  { value: "OUTSTATION", label: "Outstation", desc: "One side, 12h / 250km" },
  { value: "DAILY", label: "Daily", desc: "Per day, driver + halt" },
];

const SEAT_FILTERS = [
  { value: 4, label: "4+ seats" },
  { value: 6, label: "6+ seats" },
  { value: 7, label: "7+ seats" },
];

const VEHICLE_STATUS: Record<string, { label: string; color: "success" | "warning" | "default" | "error" }> = {
  ACTIVE: { label: "Ready", color: "success" },
  ON_TRIP: { label: "On trip", color: "warning" },
  MAINTENANCE: { label: "Maintenance", color: "error" },
  PENDING: { label: "Pending", color: "default" },
};

function PriceLine({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <Stack direction="row" justifyContent="space-between" gap={2}>
      <Typography fontSize={strong ? 14 : 12.5} color={strong ? "text.primary" : "text.secondary"} fontWeight={strong ? 800 : 500}>
        {label}
      </Typography>
      <Typography fontSize={strong ? 16 : 12.5} fontWeight={strong ? 900 : 700}>{value}</Typography>
    </Stack>
  );
}

export default function CareCabQuotePanel({ customerId, onBook, onIssue }: Props) {
  const theme = useTheme();
  const maps = useGoogleMaps();

  const [meta, setMeta] = useState<CabBookingMeta | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [rateCard, setRateCard] = useState<RentalRateCard | null>(null);

  const [cityId, setCityId] = useState<number | "">("");
  const [tripType, setTripType] = useState("LOCAL");
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [fuel, setFuel] = useState("");
  const [minSeats, setMinSeats] = useState<number | "">("");
  const [readyOnly, setReadyOnly] = useState(true);

  const [rentalType, setRentalType] = useState("LOCAL");
  const [vehicleClass, setVehicleClass] = useState("");
  const [rateId, setRateId] = useState<number | null>(null);
  const [afterMidnight, setAfterMidnight] = useState(false);

  const [pickup, setPickup] = useState<Loc>(EMPTY_LOC);
  const [drop, setDrop] = useState<Loc>(EMPTY_LOC);
  const [pickupAt, setPickupAt] = useState(() => localDateTime(new Date(Date.now() + 2 * 3600_000)));
  const [returnAt, setReturnAt] = useState("");

  const [quote, setQuote] = useState<CabBookingQuote | null>(null);
  const [rentalQuote, setRentalQuote] = useState<RentalQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [error, setError] = useState("");

  // ── Load meta (city supply included) ─────────────────────────
  useEffect(() => {
    let alive = true;
    setMetaLoading(prev => (meta ? prev : true));
    customerCareService.getCabMeta(cityId ? Number(cityId) : undefined)
      .then(data => {
        if (!alive) return;
        setMeta(data);
        if (!cityId && data.cities[0]) setCityId(data.cities[0].id);
        if (!categoryId && data.vehicle_categories[0]) setCategoryId(data.vehicle_categories[0].id);
        const enabled = data.trip_types?.filter(t => t.enabled).map(t => t.code) ?? [];
        if (enabled.length && !enabled.includes(tripType)) setTripType(enabled[0]);
      })
      .catch(e => { if (alive) setError(apiErrorMessage(e, "Could not load cab pricing data.")); })
      .finally(() => { if (alive) setMetaLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cityId]);

  // ── Rate card for the city, with this customer's agreed prices ─
  useEffect(() => {
    if (!cityId) { setRateCard(null); return; }
    let alive = true;
    customerCareService.getCabRateCard({ city_id: Number(cityId), customer_id: customerId })
      .then(card => { if (alive) setRateCard(card); })
      .catch(() => { if (alive) setRateCard(null); });
    return () => { alive = false; };
  }, [cityId, customerId]);

  // Any change to the priced trip voids the quote: a fare is the server's
  // answer about these places, this cab and this time.
  useEffect(() => {
    setQuote(null);
    setRentalQuote(null);
    setError("");
  }, [cityId, tripType, categoryId, vehicleClass, rentalType, rateId, afterMidnight,
      pickup.address, drop.address, pickupAt, returnAt]);

  const enabledTripCodes = useMemo(
    () => (meta?.trip_types?.length
      ? new Set(meta.trip_types.filter(t => t.enabled).map(t => t.code))
      : null),
    [meta],
  );
  const tripTypes = meta?.trip_types?.filter(t => t.enabled) ?? [];
  const roundTrip = tripType === "ROUND_TRIP";

  // ── Rate-card classes and the selected package ───────────────
  const classesForType: RateClass[] = useMemo(
    () => (rateCard?.classes ?? []).filter(c => c.packages.some(p => p.rental_type === rentalType)),
    [rateCard, rentalType],
  );
  const selectedClass = classesForType.find(c => c.vehicle_class === vehicleClass) ?? null;
  const classPackages: RatePackage[] = (selectedClass?.packages ?? []).filter(p => p.rental_type === rentalType);
  const selectedPackage = classPackages.find(p => p.rate_id === rateId) ?? classPackages[0] ?? null;

  // Keep the class in step with the category filter, so choosing "SUV" in
  // the filters does not leave the panel quoting a Sedan package.
  useEffect(() => {
    if (!classesForType.length) { setVehicleClass(""); return; }
    const forCategory = categoryId
      ? classesForType.find(c => c.vehicle_category_id === Number(categoryId))
      : null;
    const current = classesForType.find(c => c.vehicle_class === vehicleClass);
    if (current) return;
    const next = forCategory ?? classesForType[0];
    setVehicleClass(next.vehicle_class);
    setRateId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classesForType, categoryId]);

  // ── Fleet: cabs and partners behind the filters ───────────────
  const fleet = meta?.fleet;
  const vehicles: FleetVehicle[] = useMemo(() => {
    const list = fleet?.vehicles ?? [];
    return list.filter(v => {
      if (categoryId && v.vehicle_category_id !== Number(categoryId)) return false;
      if (fuel && (v.fuel_type || "").toUpperCase() !== fuel) return false;
      if (minSeats && num(v.seating_capacity) < Number(minSeats)) return false;
      if (readyOnly && v.status !== "ACTIVE") return false;
      return true;
    });
  }, [fleet, categoryId, fuel, minSeats, readyOnly]);

  const readyCount = vehicles.filter(v => v.status === "ACTIVE").length;
  const onTripCount = vehicles.filter(v => v.status === "ON_TRIP").length;
  const partnerCount = new Set(vehicles.filter(v => v.partner_id).map(v => v.partner_id)).size;
  const fuelOptions = useMemo(() => {
    const set = new Set<string>();
    (fleet?.vehicles ?? []).forEach(v => { if (v.fuel_type) set.add(v.fuel_type.toUpperCase()); });
    return Array.from(set).sort();
  }, [fleet]);

  const selectedCategory = meta?.vehicle_categories.find(c => c.id === categoryId) ?? null;
  const selectedCity = meta?.cities.find(c => c.id === cityId) ?? null;

  // ── Quote ─────────────────────────────────────────────────────
  const getQuote = useCallback(async () => {
    if (!cityId) { setError("Choose a city first."); return; }
    if (!pickupAt) { setError("Choose a pickup date and time."); return; }
    if (roundTrip && !returnAt) { setError("Choose a return date and time for the round trip."); return; }
    if (!selectedPackage && (!pickup.address.trim() || !drop.address.trim())) {
      setError("Enter both pickup and drop locations — distance pricing needs the route.");
      return;
    }
    if (!selectedPackage && !categoryId) { setError("Choose a vehicle category."); return; }

    setQuoting(true);
    setError("");
    try {
      if (selectedPackage && selectedClass) {
        const rq = await customerCareService.quoteRentalBooking({
          city_id: Number(cityId),
          customer_id: customerId,
          vehicle_class: selectedClass.vehicle_class,
          rental_type: rentalType,
          hours: selectedPackage.included_hours,
          km: selectedPackage.included_km,
          days: 1,
          returned_after_midnight: afterMidnight,
          pickup_datetime: new Date(pickupAt).toISOString(),
        });
        setRentalQuote(rq);
        setQuote(null);
      } else {
        const q = await customerCareService.quoteCabBooking({
          city_id: Number(cityId),
          vehicle_category_id: Number(categoryId),
          trip_type: tripType,
          pickup_location: pickup.address.trim(),
          drop_location: drop.address.trim(),
          pickup_datetime: new Date(pickupAt).toISOString(),
          return_datetime: roundTrip && returnAt ? new Date(returnAt).toISOString() : null,
          customer_id: customerId,
        });
        setQuote(q);
        setRentalQuote(null);
      }
    } catch (e: any) {
      setQuote(null);
      setRentalQuote(null);
      setError(apiErrorMessage(e, "Could not price this cab trip."));
    } finally {
      setQuoting(false);
    }
  }, [cityId, pickupAt, returnAt, roundTrip, selectedPackage, selectedClass, pickup, drop,
      categoryId, customerId, rentalType, afterMidnight, tripType]);

  const quoted = !!quote || !!rentalQuote;
  const quoteTotal = rentalQuote ? num(rentalQuote.total) : quote ? num(quote.total) : 0;

  function handleBook() {
    if (!cityId || !quoted) return;
    const prefill: CabBookingPrefill = {
      city_id: Number(cityId),
      trip_type: tripType,
      pricing_mode: rentalQuote ? "PACKAGE" : "PER_KM",
      vehicle_category_id: categoryId ? Number(categoryId) : (selectedClass?.vehicle_category_id ?? null),
      vehicle_class: rentalQuote ? rentalQuote.vehicle_class : null,
      rental_type: rentalQuote ? rentalType : null,
      hours: selectedPackage?.included_hours ?? null,
      km: selectedPackage?.included_km ?? null,
      days: 1,
      returned_after_midnight: afterMidnight,
      pickup,
      drop,
      pickup_datetime: pickupAt ? new Date(pickupAt).toISOString() : null,
      return_datetime: roundTrip && returnAt ? new Date(returnAt).toISOString() : null,
    };
    onBook(prefill);
  }

  if (metaLoading && !meta) {
    return <Box sx={{ display: "grid", placeItems: "center", py: 6 }}><CircularProgress /></Box>;
  }

  return (
    <Stack gap={2}>
      <Alert severity="info" icon={<DirectionsCar />} sx={{ borderRadius: 2.5 }}>
        Quote with the rate-card package the city sells, check which cabs and partners
        stand behind it, then continue to the cab desk with the whole trip filled in.
      </Alert>

      {error && <Alert severity="error" onClose={() => setError("")} sx={{ borderRadius: 2 }}>{error}</Alert>}

      {/* ── City + supply summary ─────────────────────────────── */}
      <Grid container spacing={2}>
        <Grid item xs={12} sm={5}>
          <TextField
            select fullWidth size="small" label="City"
            value={cityId}
            onChange={e => {
              setCityId(Number(e.target.value));
              setCategoryId("");
              setVehicleClass("");
              setRateId(null);
              setPickup(EMPTY_LOC);
              setDrop(EMPTY_LOC);
            }}
          >
            {(meta?.cities ?? []).map(city => (
              <MenuItem key={city.id} value={city.id}>{city.name}</MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={7}>
          <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center" sx={{ height: "100%" }}>
            <Chip
              icon={<DirectionsCar sx={{ fontSize: "15px !important" }} />}
              label={`${readyCount} cab${readyCount === 1 ? "" : "s"} ready`}
              color={readyCount > 0 ? "success" : "default"}
              variant={readyCount > 0 ? "filled" : "outlined"}
              sx={{ fontWeight: 700 }}
            />
            <Chip
              icon={<PeopleAlt sx={{ fontSize: "15px !important" }} />}
              label={`${partnerCount} partner${partnerCount === 1 ? "" : "s"}`}
              variant="outlined"
              sx={{ fontWeight: 700 }}
            />
            {onTripCount > 0 && (
              <Chip label={`${onTripCount} on trip`} size="small" variant="outlined" sx={{ fontWeight: 600 }} />
            )}
            {maps.apiKey && !maps.ok && (
              <Chip
                icon={<Warning sx={{ fontSize: "14px !important" }} />}
                label={maps.status === "billing" ? "Maps: billing issue" : "Maps: not loaded"}
                size="small" color="warning" variant="outlined"
              />
            )}
            {maps.ok && (
              <Chip
                icon={<Verified sx={{ fontSize: "14px !important" }} />}
                label="Address search on"
                size="small" color="success" variant="outlined"
              />
            )}
          </Stack>
        </Grid>
      </Grid>

      {/* ── Filters ───────────────────────────────────────────── */}
      <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2.5 }}>
        <Typography fontWeight={700} fontSize={11.5} color="text.secondary" letterSpacing={0.6} mb={1}>
          FILTER THE FLEET
        </Typography>
        <Grid container spacing={1.5} alignItems="center">
          <Grid item xs={6} sm={3}>
            <FormControl fullWidth size="small">
              <InputLabel>Cab category</InputLabel>
              <Select
                label="Cab category" value={categoryId}
                onChange={e => {
                  const next = e.target.value === "" ? "" : Number(e.target.value);
                  setCategoryId(next);
                  if (next) {
                    const match = classesForType.find(c => c.vehicle_category_id === next);
                    if (match) { setVehicleClass(match.vehicle_class); setRateId(null); }
                  }
                }}
              >
                <MenuItem value="">All categories</MenuItem>
                {(meta?.vehicle_categories ?? []).map(vc => {
                  const supply = fleet?.by_category?.[String(vc.id)];
                  return (
                    <MenuItem key={vc.id} value={vc.id}>
                      {vc.category_name}
                      {vc.seating_capacity ? ` · ${vc.seating_capacity} seats` : ""}
                      {supply ? ` · ${supply.ready} ready` : ""}
                    </MenuItem>
                  );
                })}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={6} sm={2.4}>
            <FormControl fullWidth size="small">
              <InputLabel>Seats</InputLabel>
              <Select label="Seats" value={minSeats} onChange={e => setMinSeats(e.target.value === "" ? "" : Number(e.target.value))}>
                <MenuItem value="">Any</MenuItem>
                {SEAT_FILTERS.map(s => <MenuItem key={s.value} value={s.value}>{s.label}</MenuItem>)}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={6} sm={2.4}>
            <FormControl fullWidth size="small">
              <InputLabel>Fuel</InputLabel>
              <Select label="Fuel" value={fuel} onChange={e => setFuel(String(e.target.value))}>
                <MenuItem value="">Any fuel</MenuItem>
                {fuelOptions.map(f => (
                  <MenuItem key={f} value={f}>{f.charAt(0) + f.slice(1).toLowerCase()}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={6} sm={4.2}>
            <FormControlLabel
              control={<Switch size="small" checked={readyOnly} onChange={e => setReadyOnly(e.target.checked)} />}
              label={<Typography fontSize={12.5}>Only cabs ready to assign</Typography>}
            />
          </Grid>
        </Grid>
      </Paper>

      {/* ── Package / per-km price ────────────────────────────── */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
        <Stack direction="row" alignItems="center" gap={1} mb={1.5}>
          <LocalOffer sx={{ fontSize: 18, color: theme.palette.primary.main }} />
          <Typography fontWeight={800} fontSize={14}>
            {selectedPackage ? "Rate-card package" : "Distance pricing"}
          </Typography>
          {selectedCategory && <Chip size="small" label={selectedCategory.category_name} variant="outlined" />}
        </Stack>

        {rateCard ? (
          <>
            <ToggleButtonGroup
              exclusive size="small" value={rentalType}
              onChange={(_e, v) => { if (v) { setRentalType(v); setRateId(null); } }}
              sx={{ mb: 1.5, "& .MuiToggleButton-root": { textTransform: "none", fontWeight: 700, px: 2 } }}
            >
              {RENTAL_TYPES.filter(rt => rateCard.rental_types.includes(rt.value)).map(rt => (
                <ToggleButton key={rt.value} value={rt.value} title={rt.desc}>{rt.label}</ToggleButton>
              ))}
            </ToggleButtonGroup>

            <Grid container spacing={1.5}>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Vehicle class</InputLabel>
                  <Select
                    label="Vehicle class" value={selectedClass?.vehicle_class ?? ""}
                    onChange={e => { setVehicleClass(String(e.target.value)); setRateId(null); }}
                  >
                    {classesForType.map(c => {
                      const p = c.packages.find(x => x.rental_type === rentalType);
                      return (
                        <MenuItem key={c.vehicle_class} value={c.vehicle_class}>
                          {c.label}{c.seating_capacity ? ` · ${c.seating_capacity} seats` : ""}
                          {p ? ` · ₹${num(p.price).toLocaleString("en-IN")}` : ""}
                        </MenuItem>
                      );
                    })}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={6}>
                <Stack direction="row" gap={1} flexWrap="wrap" sx={{ pt: 0.5 }}>
                  {classPackages.map(p => {
                    const active = selectedPackage?.rate_id === p.rate_id;
                    return (
                      <Paper
                        key={p.rate_id} variant="outlined"
                        onClick={() => setRateId(p.rate_id)}
                        sx={{
                          px: 1.5, py: 0.75, borderRadius: 2, cursor: "pointer",
                          borderColor: active ? "#22C55E" : "divider",
                          borderWidth: active ? 2 : 1,
                          bgcolor: active ? alpha("#22C55E", 0.06) : "background.paper",
                        }}
                      >
                        <Typography fontSize={12} fontWeight={700}>
                          {p.included_hours}h / {p.included_km}km
                        </Typography>
                        <Typography fontSize={11.5} color={active ? "#16A34A" : "text.secondary"}>
                          ₹{num(p.price).toLocaleString("en-IN")}
                        </Typography>
                      </Paper>
                    );
                  })}
                  {classPackages.length === 0 && (
                    <Typography fontSize={12} color="text.secondary" sx={{ pt: 1 }}>
                      This class has no {rentalType.toLowerCase()} package here — the trip
                      will be quoted by distance instead.
                    </Typography>
                  )}
                </Stack>
              </Grid>
            </Grid>

            {selectedPackage && (
              <Typography variant="caption" color="text.secondary" display="block" mt={1}>
                Included {selectedPackage.included_hours}h / {selectedPackage.included_km}km ·
                extra ₹{num(selectedPackage.extra_hour_rate).toLocaleString("en-IN")}/h and
                ₹{num(selectedPackage.extra_km_rate).toLocaleString("en-IN")}/km
                {num(selectedPackage.midnight_return_charge) > 0 &&
                  ` · midnight return ${money(selectedPackage.midnight_return_charge)}`}
              </Typography>
            )}
          </>
        ) : (
          <Typography fontSize={12.5} color="text.secondary">
            No rate card for this city — the trip is priced per kilometre from the city sheet.
          </Typography>
        )}
      </Paper>

      {/* ── Route & schedule ──────────────────────────────────── */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
        <Stack direction="row" alignItems="center" gap={1} mb={1.5}>
          <Route sx={{ fontSize: 18, color: "#22C55E" }} />
          <Typography fontWeight={800} fontSize={14}>Route & schedule</Typography>
        </Stack>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={6}>
            <LocationAutocomplete
              label="Pickup location"
              value={pickup.address}
              onChange={val => setPickup({ address: val, lat: null, lng: null })}
              onCoordinates={(lat, lng, address) => setPickup({ address, lat, lng })}
              apiKey={maps.apiKey}
              cityName={selectedCity?.name}
              markerColor="green"
              required
              placeholder="Search pickup address…"
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <LocationAutocomplete
              label="Drop location"
              value={drop.address}
              onChange={val => setDrop({ address: val, lat: null, lng: null })}
              onCoordinates={(lat, lng, address) => setDrop({ address, lat, lng })}
              apiKey={maps.apiKey}
              cityName={selectedCity?.name}
              markerColor="red"
              required
              placeholder="Search drop address…"
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              select fullWidth size="small" label="Trip type"
              value={tripType} onChange={e => setTripType(e.target.value)}
            >
              {tripTypes.map(t => (
                <MenuItem key={t.code} value={t.code}>{t.code.replace(/_/g, " ")}</MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth size="small" type="datetime-local" label="Pickup"
              value={pickupAt} onChange={e => setPickupAt(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>
          {roundTrip && (
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth size="small" type="datetime-local" label="Return"
                value={returnAt} onChange={e => setReturnAt(e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
          )}
          {rentalType === "OUTSTATION" && selectedPackage && (
            <Grid item xs={12} sm={6} display="flex" alignItems="center">
              <FormControlLabel
                control={<Switch size="small" checked={afterMidnight} onChange={e => setAfterMidnight(e.target.checked)} />}
                label={<Typography fontSize={12}>Returns after midnight</Typography>}
              />
            </Grid>
          )}
        </Grid>
        {(enabledTripCodes && !enabledTripCodes.has(tripType)) && (
          <Alert severity="warning" sx={{ mt: 1.5, borderRadius: 2 }}>
            This trip type is switched off in Settings → Cab Booking, so the booking
            desk will refuse it.
          </Alert>
        )}
      </Paper>

      <Button
        variant="outlined"
        startIcon={quoting ? <CircularProgress size={15} /> : <Refresh />}
        onClick={getQuote}
        disabled={quoting}
        sx={{ alignSelf: "flex-start", borderRadius: 2, textTransform: "none", fontWeight: 700 }}
      >
        Get cab price
      </Button>

      {/* ── Quote ─────────────────────────────────────────────── */}
      {quoted && (
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
          <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap={1} mb={1.5}>
            <Box>
              <Typography fontWeight={800} fontSize={15}>
                {rentalQuote
                  ? `${rentalQuote.vehicle_label ?? rentalQuote.vehicle_class} · ${rentalQuote.rental_type}`
                  : `${selectedCategory?.category_name ?? "Cab"} · ${tripType.replace(/_/g, " ")}`}
              </Typography>
              <Typography fontSize={11.5} color="text.secondary">
                {rentalQuote
                  ? `${num(rentalQuote.hours)}h / ${num(rentalQuote.km)}km package`
                  : `${num(quote?.distance_km).toLocaleString("en-IN", { maximumFractionDigits: 1 })} km · ${num(quote?.billable_km).toLocaleString("en-IN", { maximumFractionDigits: 1 })} billable km`}
              </Typography>
            </Box>
            <Chip size="small" label="Server price" color="success" variant="outlined" sx={{ fontWeight: 700 }} />
          </Stack>

          <Stack gap={1}>
            {rentalQuote ? (
              <>
                <PriceLine label="Package price" value={money(rentalQuote.applied.package_price)} />
                {num(rentalQuote.applied.extra_hour_charge) > 0 && (
                  <PriceLine label="Extra hours" value={money(rentalQuote.applied.extra_hour_charge)} />
                )}
                {num(rentalQuote.applied.extra_km_charge) > 0 && (
                  <PriceLine label="Extra km" value={money(rentalQuote.applied.extra_km_charge)} />
                )}
                <PriceLine label="Driver allowance" value={money(rentalQuote.applied.driver_allowance)} />
                {num(rentalQuote.applied.midnight_charge) > 0 && (
                  <PriceLine label="Midnight return" value={money(rentalQuote.applied.midnight_charge)} />
                )}
                <Divider />
                <PriceLine label="Estimated total" value={money(rentalQuote.total)} strong />
                {rentalQuote.custom_applied && (
                  <Chip
                    size="small" label="Agreed customer price applied" color="primary" variant="outlined"
                    sx={{ alignSelf: "flex-start", fontWeight: 700 }}
                  />
                )}
                {rentalQuote.validations.filter(v => v.severity === "ERROR").map(v => (
                  <Alert key={v.code} severity="error" sx={{ borderRadius: 2, py: 0.25 }}>
                    <Typography variant="caption">{v.message}</Typography>
                  </Alert>
                ))}
              </>
            ) : (
              <>
                <PriceLine label="Base fare" value={money(quote!.base_fare)} />
                <PriceLine label="Distance charge" value={money(quote!.distance_charge)} />
                <PriceLine label="Driver allowance" value={money(quote!.driver_allowance)} />
                <PriceLine label="Night charge" value={money(quote!.night_charge)} />
                <PriceLine label="Toll" value={money(quote!.toll)} />
                <PriceLine label="Waiting" value={money(quote!.waiting)} />
                <Divider />
                <PriceLine label="Estimated total" value={money(quote!.total)} strong />
                {quote!.notes?.length > 0 && (
                  <Alert severity="info" sx={{ mt: 0.5, borderRadius: 2, py: 0.25 }}>
                    {quote!.notes.map(note => (
                      <Typography key={note} variant="caption" display="block">{note}</Typography>
                    ))}
                  </Alert>
                )}
              </>
            )}
          </Stack>

          <Typography variant="caption" color="text.secondary" display="block" mt={1.5}>
            Quoted for {pickupAt ? format(new Date(pickupAt), "dd MMM yyyy, hh:mm aa") : "—"}
            {selectedPackage
              ? " · package price; extra hours and km are billed at the card's rates."
              : " · distance price; toll and parking are billed as actuals."}
          </Typography>

          <Divider sx={{ my: 1.5 }} />
          <Stack direction={{ xs: "column", sm: "row" }} gap={1.5}>
            <Button
              variant="outlined" startIcon={<HeadsetMic />} onClick={onIssue}
              sx={{ borderRadius: 2, textTransform: "none", fontWeight: 700, flex: 1 }}
            >
              Log issue instead
            </Button>
            <Button
              variant="contained" startIcon={<BookOnline />} onClick={handleBook}
              sx={{ borderRadius: 2, textTransform: "none", fontWeight: 700, flex: 1.4 }}
            >
              Continue to cab booking · {money(quoteTotal)}
            </Button>
          </Stack>
        </Paper>
      )}

      {/* ── The cabs behind this price ─────────────────────────── */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
        <Stack direction="row" alignItems="center" gap={1} mb={1}>
          <DirectionsCar sx={{ fontSize: 18, color: theme.palette.primary.main }} />
          <Typography fontWeight={800} fontSize={14}>Cabs & partners</Typography>
          <Typography fontSize={11.5} color="text.secondary">
            {vehicles.length} shown{selectedCategory ? ` · ${selectedCategory.category_name}` : ""}
          </Typography>
        </Stack>

        {vehicles.length === 0 ? (
          <Alert severity="warning" sx={{ borderRadius: 2 }}>
            No cab matches these filters in {selectedCity?.name ?? "this city"}.
            {readyOnly && " Turn off “Only cabs ready to assign” to see the rest of the fleet."}
          </Alert>
        ) : (
          <Stack gap={1} sx={{ maxHeight: 260, overflowY: "auto", pr: 0.5 }}>
            {vehicles.map(v => {
              const status = VEHICLE_STATUS[v.status] ?? { label: v.status, color: "default" as const };
              return (
                <Box
                  key={v.id}
                  sx={{
                    p: 1.25, borderRadius: 2, border: "1px solid", borderColor: "divider",
                    bgcolor: v.status === "ACTIVE" ? alpha(theme.palette.success.main, 0.03) : "transparent",
                  }}
                >
                  <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                    <Typography fontWeight={800} fontSize={12.5} fontFamily="monospace">
                      {v.registration_number}
                    </Typography>
                    <Chip size="small" label={v.category_name ?? "—"} sx={{ height: 19, fontSize: 10.5, fontWeight: 700 }} />
                    <Chip
                      size="small" label={status.label} color={status.color} variant="outlined"
                      sx={{ height: 19, fontSize: 10.5, fontWeight: 700 }}
                    />
                    <Typography fontSize={11.5} color="text.secondary" ml="auto">
                      {v.partner_name ?? "No partner"}
                    </Typography>
                  </Stack>
                  <Stack direction="row" gap={1.5} flexWrap="wrap" mt={0.5}>
                    <Typography fontSize={11.5} color="text.secondary">
                      {[v.vehicle_brand, v.vehicle_model || v.cab_model_name].filter(Boolean).join(" ") || "Model not recorded"}
                    </Typography>
                    <Typography fontSize={11.5} color="text.secondary">
                      · {v.fuel_type ? v.fuel_type.charAt(0) + v.fuel_type.slice(1).toLowerCase() : "Fuel n/a"}
                    </Typography>
                    <Typography fontSize={11.5} color="text.secondary">
                      · {v.seating_capacity ? `${v.seating_capacity} seats` : "Seats n/a"}
                    </Typography>
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        )}
      </Paper>
    </Stack>
  );
}
