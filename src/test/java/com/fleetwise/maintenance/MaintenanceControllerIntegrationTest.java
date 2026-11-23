package com.fleetwise.maintenance;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fleetwise.alert.Alert;
import com.fleetwise.alert.AlertRepository;
import com.fleetwise.fuellog.FuelLogRepository;
import com.fleetwise.route.RouteLogRepository;
import com.fleetwise.user.User;
import com.fleetwise.user.UserRepository;
import com.fleetwise.user.UserRole;
import com.fleetwise.vehicle.Vehicle;
import com.fleetwise.vehicle.VehicleRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class MaintenanceControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private VehicleRepository vehicleRepository;
    @Autowired
    private FuelLogRepository fuelLogRepository;
    @Autowired
    private RouteLogRepository routeLogRepository;
    @Autowired
    private MaintenanceScheduleRepository scheduleRepository;
    @Autowired
    private MaintenanceServiceRecordRepository serviceRecordRepository;
    @Autowired
    private AlertRepository alertRepository;
    @Autowired
    private MaintenanceAlertService maintenanceAlertService;
    @Autowired
    private PasswordEncoder passwordEncoder;

    private User manager;
    private User driver;
    private User otherDriver;
    private Vehicle vehicle;
    private Vehicle otherVehicle;
    private LocalDate today;

    @BeforeEach
    void setUp() {
        cleanDatabase();
        manager = seedUser("maintenance-manager@fleetwise.test", UserRole.FLEET_MANAGER);
        driver = seedUser("maintenance-driver@fleetwise.test", UserRole.DRIVER);
        otherDriver = seedUser("maintenance-other@fleetwise.test", UserRole.DRIVER);
        vehicle = seedVehicle("MAINT-001", driver.getId());
        otherVehicle = seedVehicle("MAINT-002", otherDriver.getId());
        today = LocalDate.now(ZoneId.of("Asia/Manila"));
    }

    @AfterEach
    void tearDown() {
        cleanDatabase();
    }

    @Test
    void enforcesDriverReadScopeAndManagerWriteAuthorization() throws Exception {
        MaintenanceSchedule own = seedSchedule(vehicle, "OWN_SERVICE", today.plusDays(10), null);
        MaintenanceSchedule other = seedSchedule(otherVehicle, "OTHER_SERVICE", today.plusDays(10), null);
        String driverToken = login(driver.getEmail());

        mockMvc.perform(get("/api/maintenance/schedules")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(own.getId().toString()));

        mockMvc.perform(get("/api/maintenance/schedules/" + other.getId())
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/maintenance/schedules")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload(vehicle.getId(), "DRIVER_WRITE", today.plusDays(30), null)))
                .andExpect(status().isForbidden());
    }

    @Test
    void createsCompletesAndReturnsImmutableServiceHistory() throws Exception {
        String managerToken = login(manager.getEmail());
        String createResponse = mockMvc.perform(post("/api/maintenance/schedules")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload(vehicle.getId(), "OIL_CHANGE", today, 10000.0)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("DUE"))
                .andExpect(jsonPath("$.odometer.source").value("NONE"))
                .andReturn().getResponse().getContentAsString();

        JsonNode created = objectMapper.readTree(createResponse);
        String scheduleId = created.get("id").asText();
        long version = created.get("version").asLong();
        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(UUID.fromString(scheduleId)))
                .hasSize(1);

        String completionPayload = """
                {
                  "version": %d,
                  "serviceDate": "%s",
                  "odometerKm": 10000.0,
                  "serviceCost": 2500.0,
                  "provider": "FleetWise Workshop",
                  "notes": "Completed service"
                }
                """.formatted(version, today);

        mockMvc.perform(post("/api/maintenance/schedules/" + scheduleId + "/completions")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(completionPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.schedule.nextDueDate").value(today.plusDays(180).toString()))
                .andExpect(jsonPath("$.schedule.nextDueOdometerKm").value(15000.0))
                .andExpect(jsonPath("$.serviceRecord.completedBy").value(manager.getId().toString()));

        mockMvc.perform(get("/api/maintenance/schedules/" + scheduleId + "/history")
                        .header("Authorization", "Bearer " + managerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].odometerKm").value(10000.0));

        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(UUID.fromString(scheduleId)))
                .isEmpty();
    }

    @Test
    void rejectsInvalidRecurrenceAndStaleVersionWithStableStatusCodes() throws Exception {
        String managerToken = login(manager.getEmail());
        String invalidPayload = """
                {
                  "vehicleId": "%s",
                  "maintenanceCode": "INVALID",
                  "title": "Invalid schedule",
                  "intervalDays": 180,
                  "dueSoonDays": 30,
                  "dueSoonKm": 1000.0
                }
                """.formatted(vehicle.getId());
        mockMvc.perform(post("/api/maintenance/schedules")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(invalidPayload))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("intervalDays and nextDueDate must be configured together"));

        MaintenanceSchedule schedule = seedSchedule(vehicle, "VERSIONED", today.plusDays(30), null);
        String updatePayload = """
                {
                  "version": 99,
                  "title": "Changed",
                  "intervalDays": 180,
                  "nextDueDate": "%s",
                  "dueSoonDays": 30,
                  "dueSoonKm": 1000.0
                }
                """.formatted(today.plusDays(30));
        mockMvc.perform(put("/api/maintenance/schedules/" + schedule.getId())
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePayload))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Maintenance schedule was modified concurrently"));
    }

    @Test
    void resolvesAlertsOnDeactivationAndCreatesANewOpenAlertOnReactivation() throws Exception {
        MaintenanceSchedule schedule = seedSchedule(vehicle, "REACTIVATE", today, null);
        maintenanceAlertService.evaluateVehicle(vehicle.getId());
        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).hasSize(1);
        String managerToken = login(manager.getEmail());

        String deactivated = mockMvc.perform(put("/api/maintenance/schedules/" + schedule.getId() + "/activation")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"version\":0,\"active\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false))
                .andReturn().getResponse().getContentAsString();
        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).isEmpty();

        long version = objectMapper.readTree(deactivated).get("version").asLong();
        mockMvc.perform(put("/api/maintenance/schedules/" + schedule.getId() + "/activation")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"version\":" + version + ",\"active\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(true));

        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).hasSize(1);
        assertThat(alertRepository.findAll().stream()
                .filter(alert -> schedule.getId().equals(alert.getMaintenanceScheduleId()))).hasSize(2);
    }

    @Test
    void reschedulingBackToAPriorCycleCreatesANewAlertAndPreservesHistory() throws Exception {
        MaintenanceSchedule schedule = seedSchedule(vehicle, "CYCLE_REUSE", today, null);
        maintenanceAlertService.evaluateVehicle(vehicle.getId());
        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).hasSize(1);
        String managerToken = login(manager.getEmail());

        String cycleBResponse = mockMvc.perform(put("/api/maintenance/schedules/" + schedule.getId())
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePayload(schedule.getVersion(), "Cycle B", today.plusDays(90))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nextDueDate").value(today.plusDays(90).toString()))
                .andReturn().getResponse().getContentAsString();

        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).isEmpty();
        assertThat(alertRepository.findAll().stream()
                .filter(alert -> schedule.getId().equals(alert.getMaintenanceScheduleId())))
                .singleElement()
                .satisfies(alert -> {
                    assertThat(alert.getResolvedAt()).isNotNull();
                    assertThat(alert.getDeduplicationKey()).contains(":resolved:");
                });

        long cycleBVersion = objectMapper.readTree(cycleBResponse).get("version").asLong();
        mockMvc.perform(put("/api/maintenance/schedules/" + schedule.getId())
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePayload(cycleBVersion, "Cycle A again", today)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nextDueDate").value(today.toString()));

        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).hasSize(1);
        assertThat(alertRepository.findAll().stream()
                .filter(alert -> schedule.getId().equals(alert.getMaintenanceScheduleId()))).hasSize(2);

        maintenanceAlertService.evaluateVehicle(vehicle.getId());
        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).hasSize(1);
        assertThat(alertRepository.findAll().stream()
                .filter(alert -> schedule.getId().equals(alert.getMaintenanceScheduleId()))).hasSize(2);
    }

    @Test
    void advancesEarlyAndLateDateRecurrenceFromActualServiceDate() throws Exception {
        MaintenanceSchedule early = seedSchedule(vehicle, "EARLY_SERVICE", today.plusDays(30), null);
        MaintenanceSchedule late = seedSchedule(vehicle, "LATE_SERVICE", today.minusDays(30), null);
        String managerToken = login(manager.getEmail());

        mockMvc.perform(post("/api/maintenance/schedules/" + early.getId() + "/completions")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(completionPayload(early.getVersion(), today)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.schedule.nextDueDate").value(today.plusDays(180).toString()));

        mockMvc.perform(post("/api/maintenance/schedules/" + late.getId() + "/completions")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(completionPayload(late.getVersion(), today)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.schedule.nextDueDate").value(today.plusDays(180).toString()));

        assertThat(serviceRecordRepository.findAll()).hasSize(2);
    }

    @Test
    void evaluatesOnlyFuelLogsWithOdometerAndReassignsOpenAlertOwnership() throws Exception {
        MaintenanceSchedule schedule = seedSchedule(vehicle, "MILEAGE_DUE", null, new BigDecimal("1000.00"));
        String driverToken = login(driver.getEmail());
        String managerToken = login(manager.getEmail());

        mockMvc.perform(post("/api/fuel-logs")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(fuelPayload(vehicle.getId(), null)))
                .andExpect(status().isCreated());
        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).isEmpty();

        mockMvc.perform(post("/api/fuel-logs")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(fuelPayload(vehicle.getId(), 1000.0)))
                .andExpect(status().isCreated());
        Alert alert = alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId()).getFirst();
        assertThat(alert.getDriverId()).isEqualTo(driver.getId());

        String vehicleUpdate = """
                {
                  "plateNumber": "MAINT-001",
                  "make": "Toyota",
                  "model": "Hilux",
                  "year": 2022,
                  "assignedDriverId": "%s"
                }
                """.formatted(otherDriver.getId());
        mockMvc.perform(put("/api/vehicles/" + vehicle.getId())
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(vehicleUpdate))
                .andExpect(status().isOk());

        assertThat(alertRepository.findById(alert.getId()).orElseThrow().getDriverId()).isEqualTo(otherDriver.getId());
        mockMvc.perform(get("/api/maintenance/schedules/" + schedule.getId())
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/alerts")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(get("/api/alerts")
                        .header("Authorization", "Bearer " + login(otherDriver.getEmail())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    private void cleanDatabase() {
        alertRepository.deleteAll();
        serviceRecordRepository.deleteAll();
        scheduleRepository.deleteAll();
        routeLogRepository.deleteAll();
        fuelLogRepository.deleteAll();
        vehicleRepository.deleteAll();
        userRepository.deleteAll();
    }

    private User seedUser(String email, UserRole role) {
        User user = new User();
        user.setName(role.name());
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode("StrongPass123"));
        user.setRole(role);
        return userRepository.saveAndFlush(user);
    }

    private Vehicle seedVehicle(String plate, UUID driverId) {
        Vehicle result = new Vehicle();
        result.setPlateNumber(plate);
        result.setMake("Toyota");
        result.setModel("Hilux");
        result.setYear(2022);
        result.setAssignedDriverId(driverId);
        return vehicleRepository.saveAndFlush(result);
    }

    private MaintenanceSchedule seedSchedule(
            Vehicle targetVehicle,
            String code,
            LocalDate nextDueDate,
            BigDecimal nextDueOdometer) {
        MaintenanceSchedule schedule = new MaintenanceSchedule();
        schedule.setVehicleId(targetVehicle.getId());
        schedule.setMaintenanceCode(code);
        schedule.setTitle(code);
        schedule.setIntervalDays(nextDueDate == null ? null : 180);
        schedule.setNextDueDate(nextDueDate);
        schedule.setIntervalKm(nextDueOdometer == null ? null : new BigDecimal("5000.00"));
        schedule.setNextDueOdometerKm(nextDueOdometer);
        schedule.setDueSoonDays(30);
        schedule.setDueSoonKm(new BigDecimal("1000.00"));
        schedule.setActive(true);
        schedule.setCreatedBy(manager.getId());
        return scheduleRepository.saveAndFlush(schedule);
    }

    private String createPayload(UUID vehicleId, String code, LocalDate nextDueDate, Double nextDueOdometer) {
        String mileageFields = nextDueOdometer == null ? "" : """
                , "intervalKm": 5000.0,
                  "nextDueOdometerKm": %s
                """.formatted(nextDueOdometer);
        return """
                {
                  "vehicleId": "%s",
                  "maintenanceCode": "%s",
                  "title": "%s",
                  "intervalDays": 180,
                  "nextDueDate": "%s",
                  "dueSoonDays": 30,
                  "dueSoonKm": 1000.0%s
                }
                """.formatted(vehicleId, code, code, nextDueDate, mileageFields);
    }

    private String fuelPayload(UUID vehicleId, Double odometer) {
        String odometerField = odometer == null ? "" : ", \"odometerReadingKm\": " + odometer;
        return """
                {
                  "vehicleId": "%s",
                  "logDate": "%s",
                  "litersFilled": 20.0,
                  "pricePerLiter": 70.0%s
                }
                """.formatted(vehicleId, today, odometerField);
    }

    private String updatePayload(long version, String title, LocalDate nextDueDate) {
        return """
                {
                  "version": %d,
                  "title": "%s",
                  "intervalDays": 180,
                  "nextDueDate": "%s",
                  "dueSoonDays": 30,
                  "dueSoonKm": 1000.0
                }
                """.formatted(version, title, nextDueDate);
    }

    private String completionPayload(long version, LocalDate serviceDate) {
        return """
                {
                  "version": %d,
                  "serviceDate": "%s"
                }
                """.formatted(version, serviceDate);
    }

    private String login(String email) throws Exception {
        String response = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"StrongPass123"}
                                """.formatted(email)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(response).get("token").asText();
    }
}
