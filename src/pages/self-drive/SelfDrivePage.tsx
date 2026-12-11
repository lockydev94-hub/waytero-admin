// ============================================================
// WAYTERO ADMIN — SELF-DRIVE CAR RENTAL
// Backend: app/modules/admin/self_drive_api.py (migration 0113)
//
// Two tabs, one product:
//   Cars     — price per day, deposit, km policy (unlimited), media, SEO.
//   Bookings — KYC → assign partner/car → partner hand-over → return →
//              office bill → deposit refund → partner settlement.
//
// The office, not the partner, writes money. The partner app only submits
// odometer/fuel/photos at hand-over and return.
// ============================================================

import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
  alpha,
} from "@mui/material";
import {
  Add,
  Delete,
  DirectionsCar,
  Edit,
  Refresh,
  Search,
  Visibility,
} from "@mui/icons-material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";

import MediaPicker from "../../components/media/MediaPicker";
import type { MediaLibraryItem } from "../../services/media.service";
import apiClient from "../../services/api";
import {
  selfDriveService,
  type SelfDriveBooking,
  type SelfDriveCar,
  type SelfDriveCarPayload,
} from "../../services/selfDrive.service";
import {
  customerCareService,
  type CustomerLookup,
} from "../../services/customerCare.service";
import { apiErrorMessage } from "../../utils/apiError";

const inr = (v: number) => `₹${Number(v || 0).toLocaleString("en-IN")}`;

const STATUS_COLOR: Record<string, "default" | "info" | "warning" | "success" | "error"> = {
  PENDING_PAYMENT: "warning",
  CONFIRMED: "info",
  KYC_VERIFIED: "info",
  PENDING_ASSIGNMENT: "warning",
  PENDING_PARTNER_ACCEPTANCE: "warning",
  ASSIGNED: "info",
  ON_RENT: "success",
  RETURNED: "info",
  BILL_PENDING: "warning",
  COMPLETED: "success",
  SETTLED: "success",
  CANCELLED: "error",
  NO_SHOW: "error",
};

const EMPTY_CAR: SelfDriveCarPayload = {
  name: "",
  brand: "",
  seating_capacity: 5,
  transmission: "MANUAL",
  fuel_type: "PETROL",
  per_day_price: 2000,
  included_km_per_day: 200,
  extra_km_rate: 12,
  extra_hour_rate: 150,
  included_hours_per_day: 24,
  security_deposit: 5000,
  minimum_days: 1,
  advance_percent: 100,
  city_id: null,
  gallery: [],
  features: [],
  display_order: 0,
  is_featured: false,
  is_active: true,
  image_url: null,
  description: null,
};

const EMPTY_CLOSE = {
  driven_km: 0,
  late_hours: 0,
  fuel_shortfall_amount: 0,
  damage_amount: 0,
  cleaning_amount: 0,
  challan_amount: 0,
  other_amount: 0,
  discount_amount: 0,
  refund_deposit: true,
  notes: "",
};

export default function SelfDrivePage() {
  const [tab, setTab] = useState(0);

  return (
    <Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2}>
        <Box>
          <Typography variant="h5" fontWeight={800}>
            Self-Drive Car Rental
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Per-day rental without a driver · included km and hours · extra km/hour
            billed at close · refundable deposit. Separate from Cab Rent (with driver).
          </Typography>
        </Box>
      </Stack>

      <Card sx={{ mb: 2 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 2, pt: 1 }}>
          <Tab label="Cars & Prices" />
          <Tab label="Bookings & Settlement" />
          <Tab label="Partner Fleet" />
        </Tabs>
      </Card>

      {tab === 0 ? <CarsTab /> : tab === 1 ? <BookingsTab /> : <FleetTab />}
    </Box>
  );
}

// ── Cars ─────────────────────────────────────────────────────────────────────

function CarsTab() {
  const { enqueueSnackbar } = useSnackbar();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SelfDriveCar | null>(null);
  const [form, setForm] = useState<SelfDriveCarPayload>(EMPTY_CAR);
  const [imagePicker, setImagePicker] = useState(false);

  const carsQ = useQuery({ queryKey: ["self-drive-cars"], queryFn: () => selfDriveService.listCars() });
  const citiesQ = useQuery({
    queryKey: ["cities"],
    queryFn: () =>
      apiClient
        .get<{ id: number; name: string }[]>("/admin/settings/master/cities", {
          params: { active_only: true },
        })
        .then((r) => r.data),
  });
  const settingsQ = useQuery({ queryKey: ["self-drive-settings"], queryFn: selfDriveService.getSettings });

  const save = useMutation({
    mutationFn: () =>
      editing
        ? selfDriveService.updateCar(editing.id, form)
        : selfDriveService.createCar(form),
    onSuccess: () => {
      enqueueSnackbar(editing ? "Car updated." : "Car added.", { variant: "success" });
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["self-drive-cars"] });
    },
    onError: (e) => enqueueSnackbar(apiErrorMessage(e), { variant: "error" }),
  });

  const remove = useMutation({
    mutationFn: (id: number) => selfDriveService.deleteCar(id),
    onSuccess: () => {
      enqueueSnackbar("Car deleted.", { variant: "success" });
      qc.invalidateQueries({ queryKey: ["self-drive-cars"] });
    },
    onError: (e) => enqueueSnackbar(apiErrorMessage(e), { variant: "error" }),
  });

  const saveSettings = useMutation({
    mutationFn: (payload: Parameters<typeof selfDriveService.updateSettings>[0]) =>
      selfDriveService.updateSettings(payload),
    onSuccess: () => {
      enqueueSnackbar("Rental settings saved.", { variant: "success" });
      qc.invalidateQueries({ queryKey: ["self-drive-settings"] });
    },
    onError: (e) => enqueueSnackbar(apiErrorMessage(e), { variant: "error" }),
  });

  const [terms, setTerms] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [deposit, setDeposit] = useState<string | null>(null);
  const [advance, setAdvance] = useState<string | null>(null);
  const [includedKm, setIncludedKm] = useState<string | null>(null);
  const [extraKmRate, setExtraKmRate] = useState<string | null>(null);
  const [includedHours, setIncludedHours] = useState<string | null>(null);

  const settings = settingsQ.data;
  const termsValue = terms ?? settings?.terms ?? "";
  const enabledValue = enabled ?? settings?.enabled ?? true;
  const depositValue = deposit ?? settings?.default_deposit ?? "5000";
  const advanceValue = advance ?? settings?.advance_percent ?? "100";
  const includedKmValue =
    includedKm ?? settings?.default_included_km_per_day ?? "200";
  const extraKmRateValue =
    extraKmRate ?? settings?.default_extra_km_rate ?? "12";
  const includedHoursValue =
    includedHours ?? settings?.default_included_hours_per_day ?? "24";

  function openNew() {
    setEditing(null);
    setForm({
      ...EMPTY_CAR,
      included_km_per_day: Number(includedKmValue) || 200,
      extra_km_rate: Number(extraKmRateValue) || 0,
      included_hours_per_day: Number(includedHoursValue) || 24,
      city_id: citiesQ.data?.[0]?.id ?? null,
    });
    setOpen(true);
  }

  function openEdit(car: SelfDriveCar) {
    setEditing(car);
    setForm({
      name: car.name,
      slug: car.slug,
      brand: car.brand,
      model_year: car.model_year,
      seating_capacity: car.seating_capacity,
      transmission: car.transmission,
      fuel_type: car.fuel_type,
      luggage_capacity: car.luggage_capacity,
      description: car.description,
      per_day_price: car.per_day_price,
      included_km_per_day: car.included_km_per_day,
      extra_km_rate: car.extra_km_rate,
      extra_hour_rate: car.extra_hour_rate,
      included_hours_per_day: car.included_hours_per_day,
      security_deposit: car.security_deposit,
      minimum_days: car.minimum_days,
      advance_percent: car.advance_percent,
      city_id: car.city_id,
      image_url: car.image_url,
      gallery: car.gallery,
      features: car.features,
      terms: car.terms,
      seo_title: car.seo_title,
      seo_description: car.seo_description,
      seo_keywords: car.seo_keywords,
      display_order: car.display_order,
      is_featured: car.is_featured,
      is_active: car.is_active,
    });
    setOpen(true);
  }

  return (
    <Box>
      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="subtitle1" fontWeight={700} mb={1.5}>
            Rental policy
          </Typography>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems="flex-start">
            <FormControlLabel
              control={
                <Switch
                  checked={enabledValue}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
              }
              label="Self-drive booking open"
            />
            <TextField
              size="small"
              label="Default deposit (₹)"
              type="number"
              value={depositValue}
              onChange={(e) => setDeposit(e.target.value)}
              sx={{ width: 180 }}
            />
            <TextField
              size="small"
              label="Advance %"
              type="number"
              value={advanceValue}
              onChange={(e) => setAdvance(e.target.value)}
              sx={{ width: 140 }}
            />
            <TextField
              size="small"
              label="Default included km/day"
              type="number"
              value={includedKmValue}
              onChange={(e) => setIncludedKm(e.target.value)}
              sx={{ width: 190 }}
            />
            <TextField
              size="small"
              label="Default extra km rate (₹/km)"
              type="number"
              value={extraKmRateValue}
              onChange={(e) => setExtraKmRate(e.target.value)}
              sx={{ width: 200 }}
            />
            <TextField
              size="small"
              label="Default included hours/day"
              type="number"
              value={includedHoursValue}
              onChange={(e) => setIncludedHours(e.target.value)}
              sx={{ width: 200 }}
            />
            <Button
              variant="contained"
              onClick={() =>
                saveSettings.mutate({
                  enabled: enabledValue,
                  default_deposit: Number(depositValue || 0),
                  advance_percent: Number(advanceValue || 0),
                  default_included_km_per_day: Number(includedKmValue || 0),
                  default_extra_km_rate: Number(extraKmRateValue || 0),
                  default_included_hours_per_day: Number(includedHoursValue || 24),
                })
              }
              disabled={saveSettings.isPending}
            >
              Save policy
            </Button>
          </Stack>
          <TextField
            sx={{ mt: 2 }}
            fullWidth
            multiline
            minRows={4}
            label="Terms & conditions (customer-facing)"
            value={termsValue}
            onChange={(e) => setTerms(e.target.value)}
          />
          <Button
            sx={{ mt: 1 }}
            variant="outlined"
            onClick={() => saveSettings.mutate({ terms: termsValue })}
            disabled={saveSettings.isPending}
          >
            Save terms
          </Button>
          <Typography variant="caption" display="block" color="text.secondary" mt={1}>
            Each rental day includes 200 km and 24 hours by default. Set the per-km
            and per-hour rates on each car; km and hours beyond the included allowance
            are billed when the rental is closed.
          </Typography>
        </CardContent>
      </Card>

      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5}>
        <Typography variant="subtitle1" fontWeight={700}>
          Cars ({carsQ.data?.length ?? 0})
        </Typography>
        <Stack direction="row" spacing={1}>
          <IconButton onClick={() => carsQ.refetch()} size="small">
            <Refresh fontSize="small" />
          </IconButton>
          <Button startIcon={<Add />} variant="contained" onClick={openNew}>
            Add car
          </Button>
        </Stack>
      </Stack>

      <TableContainer component={Card}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Car</TableCell>
              <TableCell>Seats / Gear</TableCell>
              <TableCell align="right">Per day</TableCell>
              <TableCell align="right">Included</TableCell>
              <TableCell align="right">Extra km / hour</TableCell>
              <TableCell align="right">Deposit</TableCell>
              <TableCell>City</TableCell>
              <TableCell align="right">Fleet</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {carsQ.isLoading ? (
              <TableRow>
                <TableCell colSpan={10} align="center">
                  <CircularProgress size={22} />
                </TableCell>
              </TableRow>
            ) : (
              (carsQ.data ?? []).map((car) => (
                <TableRow key={car.id} hover>
                  <TableCell>
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      {car.image_url ? (
                        <Box
                          component="img"
                          src={car.image_url}
                          alt={car.name}
                          sx={{ width: 44, height: 32, borderRadius: 1, objectFit: "cover" }}
                        />
                      ) : (
                        <Box
                          sx={{
                            width: 44,
                            height: 32,
                            borderRadius: 1,
                            bgcolor: (t) => alpha(t.palette.primary.main, 0.08),
                            display: "grid",
                            placeItems: "center",
                          }}
                        >
                          <DirectionsCar fontSize="small" color="primary" />
                        </Box>
                      )}
                      <Box>
                        <Typography variant="body2" fontWeight={700}>
                          {car.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          /self-drive/cars/{car.slug}
                        </Typography>
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell>
                    {car.seating_capacity ?? "—"} ·{" "}
                    {car.transmission === "AUTOMATIC" ? "Auto" : "Manual"}
                  </TableCell>
                  <TableCell align="right">{inr(car.per_day_price)}</TableCell>
                  <TableCell align="right">
                    {car.included_km_per_day} km · {car.included_hours_per_day} h
                  </TableCell>
                  <TableCell align="right">
                    {inr(car.extra_km_rate)}/km · {inr(car.extra_hour_rate)}/h
                  </TableCell>
                  <TableCell align="right">{inr(car.security_deposit)}</TableCell>
                  <TableCell>{car.city_name ?? "All cities"}</TableCell>
                  <TableCell align="right">{car.vehicle_count}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={car.is_active ? "Active" : "Hidden"}
                      color={car.is_active ? "success" : "default"}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="Edit">
                      <IconButton size="small" onClick={() => openEdit(car)}>
                        <Edit fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => {
                          if (window.confirm(`Delete ${car.name}?`)) remove.mutate(car.id);
                        }}
                      >
                        <Delete fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>{editing ? `Edit ${editing.name}` : "Add self-drive car"}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Car name"
                fullWidth
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <TextField
                label="Slug (optional)"
                fullWidth
                value={form.slug ?? ""}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Brand"
                fullWidth
                value={form.brand ?? ""}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
              />
              <TextField
                label="Seats"
                type="number"
                fullWidth
                value={form.seating_capacity ?? ""}
                onChange={(e) =>
                  setForm({ ...form, seating_capacity: Number(e.target.value) || null })
                }
              />
              <TextField
                select
                label="Transmission"
                fullWidth
                value={form.transmission}
                onChange={(e) =>
                  setForm({ ...form, transmission: e.target.value as "MANUAL" | "AUTOMATIC" })
                }
              >
                <MenuItem value="MANUAL">Manual</MenuItem>
                <MenuItem value="AUTOMATIC">Automatic</MenuItem>
              </TextField>
              <TextField
                label="Fuel"
                fullWidth
                value={form.fuel_type ?? ""}
                onChange={(e) => setForm({ ...form, fuel_type: e.target.value })}
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Price per day (₹)"
                type="number"
                fullWidth
                value={form.per_day_price}
                onChange={(e) =>
                  setForm({ ...form, per_day_price: Number(e.target.value) || 0 })
                }
              />
              <TextField
                label="Included km / day"
                type="number"
                fullWidth
                value={form.included_km_per_day}
                onChange={(e) =>
                  setForm({ ...form, included_km_per_day: Number(e.target.value) || 0 })
                }
              />
              <TextField
                label="Extra km rate (₹/km)"
                type="number"
                fullWidth
                value={form.extra_km_rate}
                onChange={(e) =>
                  setForm({ ...form, extra_km_rate: Number(e.target.value) || 0 })
                }
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Included hours / day"
                type="number"
                fullWidth
                value={form.included_hours_per_day}
                onChange={(e) =>
                  setForm({ ...form, included_hours_per_day: Number(e.target.value) || 24 })
                }
              />
              <TextField
                label="Late hour rate (₹/hour)"
                type="number"
                fullWidth
                value={form.extra_hour_rate}
                onChange={(e) =>
                  setForm({ ...form, extra_hour_rate: Number(e.target.value) || 0 })
                }
              />
              <TextField
                label="Security deposit (₹)"
                type="number"
                fullWidth
                value={form.security_deposit}
                onChange={(e) =>
                  setForm({ ...form, security_deposit: Number(e.target.value) || 0 })
                }
              />
              <TextField
                label="Min days"
                type="number"
                fullWidth
                value={form.minimum_days}
                onChange={(e) =>
                  setForm({ ...form, minimum_days: Number(e.target.value) || 1 })
                }
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                select
                label="City"
                fullWidth
                value={form.city_id ?? ""}
                onChange={(e) =>
                  setForm({ ...form, city_id: e.target.value ? Number(e.target.value) : null })
                }
                helperText="Only cars in a city are shown there. Leave empty for all cities."
              >
                {(citiesQ.data ?? []).map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Display order"
                type="number"
                fullWidth
                value={form.display_order ?? 0}
                onChange={(e) =>
                  setForm({ ...form, display_order: Number(e.target.value) || 0 })
                }
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={!!form.is_featured}
                    onChange={(e) => setForm({ ...form, is_featured: e.target.checked })}
                  />
                }
                label="Featured"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={!!form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  />
                }
                label="Active"
              />
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField
                label="Image URL"
                fullWidth
                value={form.image_url ?? ""}
                onChange={(e) => setForm({ ...form, image_url: e.target.value || null })}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Button size="small" onClick={() => setImagePicker(true)}>
                        Media
                      </Button>
                    </InputAdornment>
                  ),
                }}
              />
            </Stack>
            <TextField
              label="Features (one per line)"
              fullWidth
              multiline
              minRows={2}
              value={(form.features ?? []).join("\n")}
              onChange={(e) =>
                setForm({
                  ...form,
                  features: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
                })
              }
            />
            <TextField
              label="Description"
              fullWidth
              multiline
              minRows={2}
              value={form.description ?? ""}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="SEO title"
                fullWidth
                value={form.seo_title ?? ""}
                onChange={(e) => setForm({ ...form, seo_title: e.target.value })}
              />
              <TextField
                label="SEO keywords"
                fullWidth
                value={form.seo_keywords ?? ""}
                onChange={(e) => setForm({ ...form, seo_keywords: e.target.value })}
              />
            </Stack>
            <TextField
              label="SEO description"
              fullWidth
              value={form.seo_description ?? ""}
              onChange={(e) => setForm({ ...form, seo_description: e.target.value })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={() => save.mutate()} disabled={save.isPending}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <MediaPicker
        open={imagePicker}
        onClose={() => setImagePicker(false)}
        onSelect={(media: MediaLibraryItem[]) => {
          if (media?.[0]?.secure_url)
            setForm({ ...form, image_url: media[0].secure_url });
          setImagePicker(false);
        }}
      />
    </Box>
  );
}

// ── Partner fleet ────────────────────────────────────────────────────────────

function FleetTab() {
  const fleetQ = useQuery({
    queryKey: ["self-drive-fleet"],
    queryFn: () => selfDriveService.listFleet(),
  });
  const carsQ = useQuery({ queryKey: ["self-drive-cars"], queryFn: () => selfDriveService.listCars() });

  return (
    <Box>
      <Alert severity="info" sx={{ mb: 2 }}>
        A partner vehicle can only be assigned to a self-drive rental once it is
        enabled here and linked to one of the cars above. The partner can also
        pick an enabled car when accepting.
      </Alert>
      <TableContainer component={Card}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Vehicle</TableCell>
              <TableCell>Partner</TableCell>
              <TableCell>Self-drive car</TableCell>
              <TableCell>Live rentals</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right" />
            </TableRow>
          </TableHead>
          <TableBody>
            {fleetQ.isLoading ? (
              <TableRow>
                <TableCell colSpan={6} align="center">
                  <CircularProgress size={22} />
                </TableCell>
              </TableRow>
            ) : (fleetQ.data ?? []).length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} align="center">
                  <Typography variant="body2" color="text.secondary" py={3}>
                    No active partner vehicles.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              (fleetQ.data ?? []).map((row) => (
                <FleetRow key={row.id} row={row} cars={carsQ.data ?? []} />
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}

function FleetRow({
  row,
  cars,
}: {
  row: import("../../services/selfDrive.service").FleetVehicle;
  cars: SelfDriveCar[];
}) {
  const { enqueueSnackbar } = useSnackbar();
  const qc = useQueryClient();
  const [carId, setCarId] = useState<number | "">(row.self_drive_car_id ?? "");

  const save = useMutation({
    mutationFn: (enabled: boolean) =>
      selfDriveService.updateFleet(
        row.id,
        enabled,
        enabled && carId ? Number(carId) : null,
      ),
    onSuccess: () => {
      enqueueSnackbar("Fleet updated.", { variant: "success" });
      qc.invalidateQueries({ queryKey: ["self-drive-fleet"] });
      qc.invalidateQueries({ queryKey: ["self-drive-cars"] });
    },
    onError: (e) => enqueueSnackbar(apiErrorMessage(e), { variant: "error" }),
  });

  return (
    <TableRow hover>
      <TableCell>
        <Typography variant="body2" fontWeight={700}>
          {row.registration_number}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {[row.vehicle_brand, row.vehicle_model].filter(Boolean).join(" ") || "—"}
          {row.seating_capacity ? ` · ${row.seating_capacity} seats` : ""}
        </Typography>
      </TableCell>
      <TableCell>
        {row.business_name || row.owner_name}
        <Typography variant="caption" display="block" color="text.secondary">
          {row.partner_mobile}
        </Typography>
      </TableCell>
      <TableCell>
        <TextField
          select
          size="small"
          value={carId}
          onChange={(e) => setCarId(e.target.value ? Number(e.target.value) : "")}
          sx={{ minWidth: 190 }}
        >
          <MenuItem value="">Not linked</MenuItem>
          {cars.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.name}
            </MenuItem>
          ))}
        </TextField>
      </TableCell>
      <TableCell>{row.live_rentals}</TableCell>
      <TableCell>
        <Chip
          size="small"
          label={row.is_self_drive ? "Self-drive" : "With driver only"}
          color={row.is_self_drive ? "success" : "default"}
        />
      </TableCell>
      <TableCell align="right">
        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button
            size="small"
            variant="outlined"
            disabled={save.isPending || !carId}
            onClick={() => save.mutate(true)}
          >
            Enable
          </Button>
          <Button
            size="small"
            color="error"
            disabled={save.isPending || !row.is_self_drive || row.live_rentals > 0}
            onClick={() => save.mutate(false)}
          >
            Disable
          </Button>
        </Stack>
      </TableCell>
    </TableRow>
  );
}

// ── Bookings ─────────────────────────────────────────────────────────────────

function BookingsTab() {
  const { enqueueSnackbar } = useSnackbar();
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<SelfDriveBooking | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [partnerId, setPartnerId] = useState<number | "">("");
  const [vehicleId, setVehicleId] = useState<number | "">("");
  const [paymentType, setPaymentType] = useState("ADVANCE");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [paymentRef, setPaymentRef] = useState("");
  const [closeForm, setCloseForm] = useState(EMPTY_CLOSE);
  const [settleRef, setSettleRef] = useState("");
  const [newOpen, setNewOpen] = useState(false);

  const bookingsQ = useQuery({
    queryKey: ["self-drive-bookings", status, q],
    queryFn: () => selfDriveService.listBookings({ status: status || undefined, q: q || undefined }),
  });

  const detailQ = useQuery({
    queryKey: ["self-drive-booking", selectedId],
    queryFn: () => selfDriveService.getBooking(selectedId as number),
    enabled: !!selectedId,
  });

  const partnersQ = useQuery({
    queryKey: ["self-drive-partners"],
    queryFn: () => selfDriveService.listPartners(),
  });

  const vehiclesQ = useQuery({
    queryKey: ["self-drive-vehicles", partnerId],
    queryFn: () => selfDriveService.listVehicles(partnerId ? Number(partnerId) : undefined),
    enabled: assignOpen,
  });

  const booking = detailQ.data ?? detail ?? null;

  function refresh(id = selectedId) {
    qc.invalidateQueries({ queryKey: ["self-drive-bookings"] });
    if (id) qc.invalidateQueries({ queryKey: ["self-drive-booking", id] });
  }

  const action = useMutation({
    mutationFn: async (run: () => Promise<SelfDriveBooking>) => run(),
    onSuccess: (data) => {
      enqueueSnackbar("Updated.", { variant: "success" });
      setDetail(data);
      refresh(data.id);
    },
    onError: (e) => enqueueSnackbar(apiErrorMessage(e), { variant: "error" }),
  });

  const openBooking = (row: SelfDriveBooking) => {
    setDetail(row);
    setSelectedId(row.id);
    const drivenKm =
      row.return_odometer != null && row.handover_odometer != null
        ? Math.max(0, row.return_odometer - row.handover_odometer)
        : 0;
    const lateHours =
      row.returned_at && new Date(row.returned_at) > new Date(row.return_due_at)
        ? Math.ceil(
            (new Date(row.returned_at).getTime() -
              new Date(row.return_due_at).getTime()) /
              3_600_000,
          )
        : 0;
    setCloseForm({ ...EMPTY_CLOSE, driven_km: drivenKm, late_hours: lateHours });
    setPaymentAmount("");
    setPaymentRef("");
    setAssignOpen(false);
  };

  const canAssign = booking && ["CONFIRMED", "KYC_VERIFIED", "PENDING_ASSIGNMENT", "PENDING_PARTNER_ACCEPTANCE", "ASSIGNED"].includes(booking.status);
  const canClose = booking && ["ON_RENT", "RETURNED", "BILL_PENDING"].includes(booking.status);
  const canCancel = booking && !["ON_RENT", "RETURNED", "COMPLETED", "SETTLED", "CANCELLED"].includes(booking.status);

  const includedKm = booking
    ? (booking.included_km_per_day || 0) * booking.days
    : 0;
  const extraKm = booking
    ? Math.max(0, closeForm.driven_km - includedKm)
    : 0;
  const extraKmAmount = booking ? extraKm * (booking.extra_km_rate || 0) : 0;

  const estFinal = useMemo(() => {
    if (!booking) return 0;
    const rental = booking.per_day_price * booking.days;
    return (
      rental +
      extraKmAmount +
      booking.extra_hour_rate * closeForm.late_hours +
      closeForm.fuel_shortfall_amount +
      closeForm.damage_amount +
      closeForm.cleaning_amount +
      closeForm.challan_amount +
      closeForm.other_amount -
      closeForm.discount_amount
    );
  }, [booking, closeForm, extraKmAmount]);

  return (
    <Box>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} mb={1.5}>
        <TextField
          select
          size="small"
          label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          sx={{ width: 220 }}
        >
          <MenuItem value="">All statuses</MenuItem>
          {Object.keys(STATUS_COLOR).map((s) => (
            <MenuItem key={s} value={s}>
              {s.replace(/_/g, " ")}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          label="Search booking / mobile / car"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search fontSize="small" />
              </InputAdornment>
            ),
          }}
          sx={{ flex: 1 }}
        />
        <Button startIcon={<Refresh />} onClick={() => refresh()}>
          Refresh
        </Button>
        <Button
          variant="contained"
          startIcon={<Add />}
          onClick={() => setNewOpen(true)}
        >
          New booking
        </Button>
      </Stack>

      <TableContainer component={Card}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Booking</TableCell>
              <TableCell>Customer</TableCell>
              <TableCell>Car</TableCell>
              <TableCell>Pick-up → due</TableCell>
              <TableCell align="right">Days</TableCell>
              <TableCell align="right">Bill</TableCell>
              <TableCell>Partner</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right" />
            </TableRow>
          </TableHead>
          <TableBody>
            {bookingsQ.isLoading ? (
              <TableRow>
                <TableCell colSpan={9} align="center">
                  <CircularProgress size={22} />
                </TableCell>
              </TableRow>
            ) : (bookingsQ.data ?? []).length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} align="center">
                  <Typography variant="body2" color="text.secondary" py={3}>
                    No self-drive bookings yet.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              (bookingsQ.data ?? []).map((row) => (
                <TableRow key={row.id} hover>
                  <TableCell>
                    <Typography variant="body2" fontWeight={700}>
                      {row.booking_number}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {new Date(row.created_at).toLocaleDateString("en-IN")}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    {row.customer_name ?? "—"}
                    <Typography variant="caption" display="block" color="text.secondary">
                      {row.customer_mobile ?? ""}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    {row.car_name ?? "—"}
                    {row.vehicle_registration ? (
                      <Typography variant="caption" display="block" color="text.secondary">
                        {row.vehicle_registration}
                      </Typography>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {new Date(row.pickup_at).toLocaleString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    <Typography variant="caption" display="block" color="text.secondary">
                      due {new Date(row.return_due_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">{row.days}</TableCell>
                  <TableCell align="right">
                    {inr(row.final_amount || row.rental_amount)}
                    <Typography variant="caption" display="block" color="text.secondary">
                      dep {inr(row.security_deposit)}
                    </Typography>
                  </TableCell>
                  <TableCell>{row.partner_business_name ?? "Unassigned"}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={row.status.replace(/_/g, " ")}
                      color={STATUS_COLOR[row.status] ?? "default"}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <IconButton size="small" onClick={() => openBooking(row)}>
                      <Visibility fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* ── Detail / workflow dialog ─────────────────────────── */}
      <Dialog open={!!booking} onClose={() => { setSelectedId(null); setDetail(null); }} fullWidth maxWidth="lg">
        <DialogTitle>
          {booking?.booking_number} · {booking?.car_name}
        </DialogTitle>
        <DialogContent dividers>
          {booking ? (
            <Stack spacing={2.5}>
              <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                <Card variant="outlined" sx={{ flex: 1 }}>
                  <CardContent>
                    <Typography variant="overline" color="text.secondary">
                      Rental
                    </Typography>
                    <Typography variant="h6" fontWeight={800}>
                      {inr(booking.per_day_price)} × {booking.days} day(s) ={" "}
                      {inr(booking.rental_amount || booking.per_day_price * booking.days)}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Pick-up {new Date(booking.pickup_at).toLocaleString("en-IN")}
                      <br />
                      Due {new Date(booking.return_due_at).toLocaleString("en-IN")}
                      {booking.handed_over_at
                        ? ` · handed over ${new Date(booking.handed_over_at).toLocaleString("en-IN")}`
                        : ""}
                      {booking.returned_at
                        ? ` · returned ${new Date(booking.returned_at).toLocaleString("en-IN")}`
                        : ""}
                    </Typography>
                    <Divider sx={{ my: 1.2 }} />
                    <Stack direction="row" spacing={2}>
                      <Box>
                        <Typography variant="caption" color="text.secondary">
                          Deposit
                        </Typography>
                        <Typography fontWeight={700}>{inr(booking.deposit_held || booking.security_deposit)}</Typography>
                      </Box>
                      <Box>
                        <Typography variant="caption" color="text.secondary">
                          Refunded
                        </Typography>
                        <Typography fontWeight={700}>{inr(booking.deposit_refunded)}</Typography>
                      </Box>
                      <Box>
                        <Typography variant="caption" color="text.secondary">
                          Paid
                        </Typography>
                        <Typography fontWeight={700}>{inr(booking.paid_amount)}</Typography>
                      </Box>
                      <Box>
                        <Typography variant="caption" color="text.secondary">
                          Bill
                        </Typography>
                        <Typography fontWeight={700}>{inr(booking.final_amount)}</Typography>
                      </Box>
                    </Stack>
                  </CardContent>
                </Card>
                <Card variant="outlined" sx={{ flex: 1 }}>
                  <CardContent>
                    <Typography variant="overline" color="text.secondary">
                      Customer & partner
                    </Typography>
                    <Typography fontWeight={700}>
                      {booking.customer_name} · {booking.customer_mobile}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      KYC: {booking.kyc_status} · {booking.city_name}
                    </Typography>
                    <Divider sx={{ my: 1.2 }} />
                    <Typography variant="body2">
                      Partner: <strong>{booking.partner_business_name ?? "not assigned"}</strong>
                      {booking.partner_mobile ? ` · ${booking.partner_mobile}` : ""}
                    </Typography>
                    <Typography variant="body2">
                      Car: {booking.vehicle_registration ?? "not assigned"}
                    </Typography>
                    {booking.settled_at ? (
                      <Alert severity="success" sx={{ mt: 1 }}>
                        Settled {new Date(booking.settled_at).toLocaleDateString("en-IN")} · payout{" "}
                        {inr(booking.partner_payout)}
                        {booking.settlement_reference ? ` · ${booking.settlement_reference}` : ""}
                      </Alert>
                    ) : null}
                  </CardContent>
                </Card>
              </Stack>

              <Stack direction="row" spacing={1} flexWrap="wrap">
                {["CONFIRMED", "KYC_VERIFIED", "PENDING_ASSIGNMENT"].includes(booking.status) ? (
                  <Button
                    variant="outlined"
                    onClick={() => action.mutate(() => selfDriveService.verifyKyc(booking.id))}
                  >
                    Verify KYC
                  </Button>
                ) : null}
                {canAssign ? (
                  <Button
                    variant="contained"
                    onClick={() => {
                      setPartnerId(booking.partner_id ?? "");
                      setVehicleId(booking.vehicle_id ?? "");
                      setAssignOpen(true);
                    }}
                  >
                    {booking.partner_id ? "Reassign" : "Assign partner"}
                  </Button>
                ) : null}
                {canCancel ? (
                  <Button
                    color="error"
                    variant="outlined"
                    onClick={() => {
                      const reason = window.prompt("Cancellation reason");
                      if (reason) action.mutate(() => selfDriveService.cancel(booking.id, reason));
                    }}
                  >
                    Cancel
                  </Button>
                ) : null}
                {booking.status === "COMPLETED" ? (
                  <Stack direction="row" spacing={1}>
                    <TextField
                      size="small"
                      label="Settlement reference"
                      value={settleRef}
                      onChange={(e) => setSettleRef(e.target.value)}
                    />
                    <Button
                      variant="contained"
                      color="success"
                      onClick={() =>
                        action.mutate(() => selfDriveService.settle(booking.id, settleRef || undefined))
                      }
                    >
                      Settle {inr(booking.partner_payout)}
                    </Button>
                  </Stack>
                ) : null}
              </Stack>

              {/* Payments */}
              <Card variant="outlined">
                <CardContent>
                  <Typography variant="subtitle1" fontWeight={700} mb={1}>
                    Record money
                  </Typography>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
                    <TextField
                      select
                      size="small"
                      label="Type"
                      value={paymentType}
                      onChange={(e) => setPaymentType(e.target.value)}
                      sx={{ width: 190 }}
                    >
                      <MenuItem value="ADVANCE">Advance</MenuItem>
                      <MenuItem value="BALANCE">Balance</MenuItem>
                      <MenuItem value="SECURITY_DEPOSIT">Security deposit</MenuItem>
                      <MenuItem value="DEPOSIT_REFUND">Deposit refund</MenuItem>
                    </TextField>
                    <TextField
                      size="small"
                      label="Amount (₹)"
                      type="number"
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(e.target.value)}
                      sx={{ width: 150 }}
                    />
                    <TextField
                      select
                      size="small"
                      label="Method"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      sx={{ width: 140 }}
                    >
                      {["CASH", "UPI", "ONLINE", "CARD"].map((m) => (
                        <MenuItem key={m} value={m}>
                          {m}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      size="small"
                      label="Reference"
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      sx={{ flex: 1 }}
                    />
                    <Button
                      variant="outlined"
                      disabled={!Number(paymentAmount) || action.isPending}
                      onClick={() =>
                        action.mutate(() =>
                          selfDriveService.payment(booking.id, {
                            payment_type: paymentType as "ADVANCE",
                            amount: Number(paymentAmount),
                            payment_method: paymentMethod,
                            reference: paymentRef || undefined,
                          }),
                        )
                      }
                    >
                      Record
                    </Button>
                  </Stack>
                </CardContent>
              </Card>

              {/* Close bill */}
              {canClose ? (
                <Card variant="outlined">
                  <CardContent>
                    <Typography variant="subtitle1" fontWeight={700} mb={1}>
                      Close rental & bill
                    </Typography>
                    <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} flexWrap="wrap">
                      {(
                        [
                          ["driven_km", "Driven km"],
                          ["late_hours", "Late hours"],
                          ["fuel_shortfall_amount", "Fuel shortfall ₹"],
                          ["damage_amount", "Damage ₹"],
                          ["cleaning_amount", "Cleaning ₹"],
                          ["challan_amount", "Challan ₹"],
                          ["other_amount", "Other ₹"],
                          ["discount_amount", "Discount ₹"],
                        ] as const
                      ).map(([key, label]) => (
                        <TextField
                          key={key}
                          size="small"
                          type="number"
                          label={label}
                          value={closeForm[key]}
                          onChange={(e) =>
                            setCloseForm({ ...closeForm, [key]: Number(e.target.value) || 0 })
                          }
                          sx={{ width: 145 }}
                        />
                      ))}
                    </Stack>
                    <Typography variant="body2" color="text.secondary" mt={1}>
                      Included {includedKm} km over {booking.days} day(s) ·{" "}
                      extra {extraKm} km × {inr(booking.extra_km_rate)} ={" "}
                      <strong>{inr(extraKmAmount)}</strong> · late {closeForm.late_hours} h ×{" "}
                      {inr(booking.extra_hour_rate)} ={" "}
                      <strong>{inr(booking.extra_hour_rate * closeForm.late_hours)}</strong>
                    </Typography>
                    <FormControlLabel
                      sx={{ mt: 1 }}
                      control={
                        <Switch
                          checked={closeForm.refund_deposit}
                          onChange={(e) =>
                            setCloseForm({ ...closeForm, refund_deposit: e.target.checked })
                          }
                        />
                      }
                      label="Refund the remaining deposit"
                    />
                    <TextField
                      fullWidth
                      size="small"
                      label="Internal note"
                      value={closeForm.notes}
                      onChange={(e) => setCloseForm({ ...closeForm, notes: e.target.value })}
                      sx={{ mt: 1 }}
                    />
                    <Stack direction="row" justifyContent="space-between" alignItems="center" mt={1.5}>
                      <Typography variant="body2" color="text.secondary">
                        Estimated final bill: <strong>{inr(estFinal)}</strong>
                      </Typography>
                      <Button
                        variant="contained"
                        disabled={action.isPending}
                        onClick={() =>
                          action.mutate(() =>
                            selfDriveService.close(booking.id, {
                              ...closeForm,
                              notes: closeForm.notes || undefined,
                            }),
                          )
                        }
                      >
                        Close & generate bill
                      </Button>
                    </Stack>
                  </CardContent>
                </Card>
              ) : null}

              {/* Inspections */}
              <Box>
                <Typography variant="subtitle1" fontWeight={700} mb={1}>
                  Hand-over / return inspections
                </Typography>
                {(booking.inspections ?? []).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No inspection recorded yet. The partner records odometer, fuel and photos.
                  </Typography>
                ) : (
                  <Stack spacing={1}>
                    {(booking.inspections ?? []).map((i) => (
                      <Card key={i.id} variant="outlined">
                        <CardContent sx={{ py: 1.2, "&:last-child": { pb: 1.2 } }}>
                          <Stack direction="row" spacing={2} flexWrap="wrap">
                            <Chip size="small" label={i.kind} color={i.kind === "HANDOVER" ? "info" : "success"} />
                            <Typography variant="body2">Odometer {i.odometer_km ?? "—"} km</Typography>
                            <Typography variant="body2">Fuel {i.fuel_percent ?? "—"}%</Typography>
                            <Typography variant="body2">
                              {new Date(i.recorded_at).toLocaleString("en-IN")}
                            </Typography>
                            {i.damage_notes ? (
                              <Typography variant="body2" color="error">
                                {i.damage_notes}
                              </Typography>
                            ) : null}
                          </Stack>
                          {i.photos.length ? (
                            <Stack direction="row" spacing={1} mt={1} flexWrap="wrap">
                              {i.photos.map((p) => (
                                <Box
                                  component="a"
                                  key={p}
                                  href={p}
                                  target="_blank"
                                  rel="noreferrer"
                                  sx={{ display: "block" }}
                                >
                                  <Box
                                    component="img"
                                    src={p}
                                    alt="inspection"
                                    sx={{ width: 72, height: 54, objectFit: "cover", borderRadius: 1 }}
                                  />
                                </Box>
                              ))}
                            </Stack>
                          ) : null}
                        </CardContent>
                      </Card>
                    ))}
                  </Stack>
                )}
              </Box>

              {/* Timeline */}
              {(booking.timeline ?? []).length ? (
                <Box>
                  <Typography variant="subtitle1" fontWeight={700} mb={1}>
                    Timeline
                  </Typography>
                  <Stack spacing={0.8}>
                    {(booking.timeline ?? []).map((t, idx) => (
                      <Typography key={idx} variant="body2" color="text.secondary">
                        <strong>{new Date(t.event_timestamp).toLocaleString("en-IN")}</strong> ·{" "}
                        {t.event_type.replace(/_/g, " ")} — {t.event_description}
                      </Typography>
                    ))}
                  </Stack>
                </Box>
              ) : null}
            </Stack>
          ) : (
            <CircularProgress />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => { setSelectedId(null); setDetail(null); }}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* New booking dialog — the office books for a customer on the phone. */}
      <NewBookingDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={(created) => {
          setNewOpen(false);
          openBooking(created);
          refresh(created.id);
        }}
      />

      {/* Assign dialog */}
      <Dialog open={assignOpen} onClose={() => setAssignOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Assign self-drive partner</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <TextField
              select
              label="Partner"
              value={partnerId}
              onChange={(e) => {
                setPartnerId(Number(e.target.value));
                setVehicleId("");
              }}
            >
              {(partnersQ.data ?? []).map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {p.business_name || p.owner_name} · {p.mobile} · {p.self_drive_vehicles} car(s)
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Physical car (optional now)"
              value={vehicleId}
              onChange={(e) => setVehicleId(Number(e.target.value))}
              helperText="The partner can pick the car when accepting."
            >
              <MenuItem value="">Let the partner choose</MenuItem>
              {(vehiclesQ.data ?? []).map((v) => (
                <MenuItem key={v.id} value={v.id}>
                  {v.registration_number} · {v.self_drive_car_name ?? v.vehicle_model ?? "car"}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAssignOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!partnerId || action.isPending}
            onClick={() => {
              if (!booking || !partnerId) return;
              action.mutate(() =>
                selfDriveService.assign(booking.id, {
                  partner_id: Number(partnerId),
                  vehicle_id: vehicleId ? Number(vehicleId) : null,
                }),
              );
              setAssignOpen(false);
            }}
          >
            Assign
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

// ── New booking (office books for a customer) ────────────────────────────────

const pad2 = (n: number) => String(n).padStart(2, "0");

/** `datetime-local` wants "YYYY-MM-DDTHH:MM" in the browser's timezone. */
function toLocalInput(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(
    d.getHours(),
  )}:${pad2(d.getMinutes())}`;
}

function defaultPickup() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return toLocalInput(d);
}

function defaultReturn() {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  d.setHours(10, 0, 0, 0);
  return toLocalInput(d);
}

function NewBookingDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (booking: SelfDriveBooking) => void;
}) {
  const { enqueueSnackbar } = useSnackbar();

  const [mobile, setMobile] = useState("");
  const [customer, setCustomer] = useState<CustomerLookup | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");

  const [carId, setCarId] = useState<number | "">("");
  const [pickupAt, setPickupAt] = useState(defaultPickup);
  const [returnAt, setReturnAt] = useState(defaultReturn);
  const [branch, setBranch] = useState("Bhubaneswar");
  const [notes, setNotes] = useState("");
  const [collectAdvance, setCollectAdvance] = useState(true);
  const [payMethod, setPayMethod] = useState("CASH");
  const [reference, setReference] = useState("");

  const carsQ = useQuery({
    queryKey: ["self-drive-cars", "active"],
    queryFn: () => selfDriveService.listCars(true),
    enabled: open,
  });

  const selectedCar = (carsQ.data ?? []).find((c) => c.id === carId) ?? null;
  const datesOk = !!pickupAt && !!returnAt && new Date(returnAt) > new Date(pickupAt);

  // Price always comes from the stored rate card, never a typed amount.
  const quoteQ = useQuery({
    queryKey: ["self-drive-quote", carId, pickupAt, returnAt],
    queryFn: () =>
      selfDriveService.quote({
        car_id: Number(carId),
        pickup_at: pickupAt,
        return_at: returnAt,
      }),
    enabled: open && !!carId && datesOk,
    retry: false,
  });

  const lookup = useMutation({
    mutationFn: () => customerCareService.lookup(mobile.replace(/\D/g, "")),
    onSuccess: (data) => {
      if (data.found && data.customer_id) {
        setCustomer(data);
        setNotFound(false);
      } else {
        setCustomer(null);
        setNotFound(true);
      }
    },
    onError: (e) => enqueueSnackbar(apiErrorMessage(e), { variant: "error" }),
  });

  const register = useMutation({
    mutationFn: () =>
      customerCareService.registerCustomer({
        first_name: firstName.trim(),
        last_name: lastName.trim() || undefined,
        mobile_number: mobile.replace(/\D/g, ""),
      }),
    onSuccess: (data) => {
      if (data.customer_id) {
        setCustomer(data);
        setNotFound(false);
        enqueueSnackbar("Customer registered.", { variant: "success" });
      }
    },
    onError: (e) => enqueueSnackbar(apiErrorMessage(e), { variant: "error" }),
  });

  const create = useMutation({
    mutationFn: () =>
      selfDriveService.createBooking({
        customer_id: Number(customer?.customer_id),
        car_id: Number(carId),
        pickup_at: pickupAt,
        return_at: returnAt,
        city_id: selectedCar?.city_id ?? null,
        pickup_branch: branch.trim() || null,
        customer_notes: notes.trim() || null,
        collect_advance: collectAdvance,
        payment_method: payMethod,
        reference: reference.trim() || null,
      }),
    onSuccess: (booking) => {
      enqueueSnackbar(`Booking ${booking.booking_number} created.`, {
        variant: "success",
      });
      reset();
      onCreated(booking);
    },
    onError: (e) => enqueueSnackbar(apiErrorMessage(e), { variant: "error" }),
  });

  function reset() {
    setMobile("");
    setCustomer(null);
    setNotFound(false);
    setFirstName("");
    setLastName("");
    setCarId("");
    setPickupAt(defaultPickup());
    setReturnAt(defaultReturn());
    setBranch("Bhubaneswar");
    setNotes("");
    setCollectAdvance(true);
    setPayMethod("CASH");
    setReference("");
  }

  function close() {
    reset();
    onClose();
  }

  const quote = quoteQ.data;
  const belowMinimum = !!quote && quote.days < quote.minimum_days;
  const canCreate =
    !!customer?.customer_id &&
    !!carId &&
    datesOk &&
    !!quote &&
    !belowMinimum &&
    !create.isPending;

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="md">
      <DialogTitle>New self-drive booking</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          {/* 1 · Who is it for? */}
          <Card variant="outlined">
            <CardContent>
              <Typography variant="subtitle1" fontWeight={700} mb={1}>
                1 · Customer
              </Typography>
              {customer?.customer_id ? (
                <Stack direction="row" alignItems="center" spacing={1.5}>
                  <Alert severity="success" sx={{ flex: 1 }}>
                    <strong>{customer.full_name || customer.first_name}</strong> ·{" "}
                    {customer.mobile_number || mobile}
                    {customer.total_bookings != null
                      ? ` · ${customer.total_bookings} previous booking(s)`
                      : ""}
                  </Alert>
                  <Button
                    size="small"
                    onClick={() => {
                      setCustomer(null);
                      setNotFound(false);
                    }}
                  >
                    Change
                  </Button>
                </Stack>
              ) : (
                <Stack spacing={1.5}>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                    <TextField
                      size="small"
                      label="Customer mobile"
                      value={mobile}
                      onChange={(e) => {
                        setMobile(e.target.value);
                        setNotFound(false);
                      }}
                      sx={{ flex: 1 }}
                    />
                    <Button
                      variant="outlined"
                      startIcon={<Search />}
                      disabled={
                        mobile.replace(/\D/g, "").length < 10 || lookup.isPending
                      }
                      onClick={() => lookup.mutate()}
                    >
                      {lookup.isPending ? "Looking up…" : "Find"}
                    </Button>
                  </Stack>
                  {notFound ? (
                    <>
                      <Alert severity="info">
                        No customer with this mobile yet. Register them, then book —
                        the number must be a real 10-digit mobile.
                      </Alert>
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                        <TextField
                          size="small"
                          label="First name"
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          sx={{ flex: 1 }}
                        />
                        <TextField
                          size="small"
                          label="Last name (optional)"
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          sx={{ flex: 1 }}
                        />
                        <Button
                          variant="contained"
                          disabled={!firstName.trim() || register.isPending}
                          onClick={() => register.mutate()}
                        >
                          {register.isPending ? "Registering…" : "Register"}
                        </Button>
                      </Stack>
                    </>
                  ) : null}
                </Stack>
              )}
            </CardContent>
          </Card>

          {/* 2 · Car and dates */}
          <Card variant="outlined">
            <CardContent>
              <Typography variant="subtitle1" fontWeight={700} mb={1}>
                2 · Car and rental period
              </Typography>
              <Stack spacing={1.5}>
                <TextField
                  select
                  size="small"
                  label="Car"
                  value={carId}
                  onChange={(e) => setCarId(Number(e.target.value))}
                  helperText={
                    selectedCar
                      ? `${inr(                    selectedCar.per_day_price)}/day · ${
                          selectedCar.included_km_per_day
                        } km/day incl. · extra ${inr(selectedCar.extra_km_rate)}/km · deposit ${
                          inr(selectedCar.security_deposit)
                        } · minimum ${selectedCar.minimum_days} day(s) · ${
                          selectedCar.vehicle_count
                        } car(s) in fleet`
                      : "Only active cars can be booked."
                  }
                >
                  {(carsQ.data ?? []).map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.name} · {inr(c.per_day_price)}/day · {c.included_km_per_day} km/day · {c.vehicle_count} car(s)
                    </MenuItem>
                  ))}
                </TextField>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                  <TextField
                    size="small"
                    type="datetime-local"
                    label="Pick-up"
                    value={pickupAt}
                    onChange={(e) => setPickupAt(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={{ flex: 1 }}
                  />
                  <TextField
                    size="small"
                    type="datetime-local"
                    label="Return due"
                    value={returnAt}
                    onChange={(e) => setReturnAt(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    error={!datesOk}
                    sx={{ flex: 1 }}
                  />
                  <TextField
                    size="small"
                    label="Pick-up branch"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    sx={{ flex: 1 }}
                  />
                </Stack>
                {!datesOk ? (
                  <Alert severity="warning">
                    Return date/time must be after pick-up.
                  </Alert>
                ) : null}
              </Stack>
            </CardContent>
          </Card>

          {/* 3 · Price from the rate card */}
          <Card variant="outlined">
            <CardContent>
              <Typography variant="subtitle1" fontWeight={700} mb={1}>
                3 · Price
              </Typography>
              {!carId || !datesOk ? (
                <Typography variant="body2" color="text.secondary">
                  Pick a car and dates to see the fare.
                </Typography>
              ) : quoteQ.isLoading ? (
                <CircularProgress size={20} />
              ) : quoteQ.isError ? (
                <Alert severity="error">{apiErrorMessage(quoteQ.error)}</Alert>
              ) : quote ? (
                <Stack spacing={0.6}>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">
                      {inr(quote.per_day_price)} × {quote.days} day(s) ·{" "}
                      {quote.included_km_total} km included
                    </Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {inr(quote.rental_amount)}
                    </Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">
                      Refundable security deposit
                    </Typography>
                    <Typography variant="body2">{inr(quote.security_deposit)}</Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">
                      Advance ({quote.advance_percent}% of rental)
                    </Typography>
                    <Typography variant="body2">{inr(quote.advance_amount)}</Typography>
                  </Stack>
                  <Divider sx={{ my: 0.5 }} />
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" fontWeight={700}>
                      Total payable at hand-over
                    </Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {inr(quote.total_payable_at_handover)}
                    </Typography>
                  </Stack>
                  {belowMinimum ? (
                    <Alert severity="warning" sx={{ mt: 1 }}>
                      Minimum rental for this car is {quote.minimum_days} day(s).
                    </Alert>
                  ) : null}
                </Stack>
              ) : null}
            </CardContent>
          </Card>

          {/* 4 · Counter payment */}
          <Card variant="outlined">
            <CardContent>
              <Typography variant="subtitle1" fontWeight={700} mb={0.5}>
                4 · Advance
              </Typography>
              <FormControlLabel
                control={
                  <Switch
                    checked={collectAdvance}
                    onChange={(e) => setCollectAdvance(e.target.checked)}
                  />
                }
                label="Advance collected at the counter (booking starts CONFIRMED)"
              />
              {collectAdvance ? (
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} mt={1}>
                  <TextField
                    select
                    size="small"
                    label="Method"
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    sx={{ width: 160 }}
                  >
                    {["CASH", "UPI", "CARD", "ONLINE"].map((m) => (
                      <MenuItem key={m} value={m}>
                        {m}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    size="small"
                    label="Reference (optional)"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    sx={{ flex: 1 }}
                  />
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  The booking starts PENDING_PAYMENT and can be assigned after an
                  advance is recorded.
                </Typography>
              )}
              <TextField
                fullWidth
                size="small"
                label="Note for the booking (optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                sx={{ mt: 1.5 }}
              />
            </CardContent>
          </Card>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!canCreate}
          onClick={() => create.mutate()}
        >
          {create.isPending ? "Booking…" : "Confirm booking"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
