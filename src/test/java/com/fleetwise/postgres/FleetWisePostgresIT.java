package com.fleetwise.postgres;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fleetwise.alert.AlertRepository;
import com.fleetwise.fuellog.FuelLog;
import com.fleetwise.fuellog.FuelLogRepository;
import com.fleetwise.route.RouteLog;
import com.fleetwise.route.RouteLogRepository;
import com.fleetwise.user.User;
import com.fleetwise.user.UserRepository;
import com.fleetwise.user.UserRole;
import com.fleetwise.vehicle.Vehicle;
import com.fleetwise.vehicle.VehicleRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("postgres-it")
@Testcontainers
class FleetWisePostgresIT {

    private static final DockerImageName POSTGIS_IMAGE = DockerImageName
            .parse("postgis/postgis:15-3.4")
            .asCompatibleSubstituteFor("postgres");

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(POSTGIS_IMAGE)
            .withDatabaseName("fleetwise_it")
            .withUsername("fleetwise_test")
            .withPassword("fleetwise_test");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private Flyway flyway;

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @Autowired
    private EntityManager entityManager;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private AlertRepository alertRepository;

    @Autowired
    private RouteLogRepository routeLogRepository;

    @Autowired
    private FuelLogRepository fuelLogRepository;

    @Autowired
    private VehicleRepository vehicleRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @BeforeEach
    void cleanDatabase() {
        alertRepository.deleteAll();
        routeLogRepository.deleteAll();
        fuelLogRepository.deleteAll();
        vehicleRepository.deleteAll();
        userRepository.deleteAll();
    }

    @AfterEach
    void cleanDatabaseAfterTest() {
        cleanDatabase();
    }

    @Test
    void appliesAllFlywayMigrationsAndValidatesHibernateSchema() {
        assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("11");
        assertThat(flyway.info().applied()).hasSize(11);
        assertThat(entityManagerFactory.isOpen()).isTrue();
        assertThat(jdbcTemplate.queryForObject("select current_database()", String.class)).isEqualTo("fleetwise_it");
    }

    @Test
    void persistsAssignmentsFuelRoutesAndInstantsWithPostgresTypes() {
        Instant persistedInstant = Instant.parse("2026-11-20T08:15:30.123456Z");
        User driver = seedUser("timestamp-driver@fleetwise.test", UserRole.DRIVER, persistedInstant);
        Vehicle vehicle = seedVehicle("PG-TIME-001", driver.getId(), persistedInstant);
        FuelLog fuelLog = seedFuelLog(vehicle, driver, persistedInstant);
        RouteLog routeLog = seedRouteLog(vehicle, driver, persistedInstant);

        entityManager.clear();

        Vehicle reloadedVehicle = vehicleRepository.findById(vehicle.getId()).orElseThrow();
        FuelLog reloadedFuelLog = fuelLogRepository.findById(fuelLog.getId()).orElseThrow();
        RouteLog reloadedRouteLog = routeLogRepository.findById(routeLog.getId()).orElseThrow();

        assertThat(reloadedVehicle.getAssignedDriverId()).isEqualTo(driver.getId());
        assertThat(reloadedVehicle.getCreatedAt()).isEqualTo(persistedInstant);
        assertThat(reloadedFuelLog.getCreatedAt()).isEqualTo(persistedInstant);
        assertThat(reloadedRouteLog.getCreatedAt()).isEqualTo(persistedInstant);
        assertThat(reloadedFuelLog.getLitersFilled()).isEqualByComparingTo("42.25");
        assertThat(reloadedRouteLog.getOriginLat()).isEqualByComparingTo("13.7565000");
    }

    @Test
    void enforcesUniqueUserEmailConstraint() {
        seedUser("duplicate@fleetwise.test", UserRole.DRIVER, null);

        assertThatThrownBy(() -> seedUser("duplicate@fleetwise.test", UserRole.DRIVER, null))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void enforcesUniqueVehiclePlateConstraint() {
        User driver = seedUser("plate-driver@fleetwise.test", UserRole.DRIVER, null);
        seedVehicle("PG-UNIQUE", driver.getId(), null);

        assertThatThrownBy(() -> seedVehicle("PG-UNIQUE", driver.getId(), null))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void enforcesFuelAndRouteForeignKeys() {
        UUID missingVehicleId = UUID.randomUUID();
        UUID missingDriverId = UUID.randomUUID();

        assertThatThrownBy(() -> jdbcTemplate.update("""
                insert into fuel_logs
                    (id, vehicle_id, driver_id, log_date, liters_filled, price_per_liter, total_cost, created_at)
                values (?, ?, ?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID(), missingVehicleId, missingDriverId, LocalDate.of(2026, 11, 20),
                new BigDecimal("10.00"), new BigDecimal("70.00"), new BigDecimal("700.00"),
                Timestamp.from(Instant.now())))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbcTemplate.update("""
                insert into route_logs
                    (id, vehicle_id, driver_id, trip_date, origin_lat, origin_lng,
                     destination_lat, destination_lng, distance_km, created_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID(), missingVehicleId, missingDriverId, LocalDate.of(2026, 11, 20),
                new BigDecimal("13.7565000"), new BigDecimal("121.0583000"),
                new BigDecimal("13.9411000"), new BigDecimal("121.1636000"),
                new BigDecimal("25.00"), Timestamp.from(Instant.now())))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void returnsOnlyVehiclesAssignedToTheAuthenticatedDriver() throws Exception {
        User driver = seedUser("assigned-driver@fleetwise.test", UserRole.DRIVER, null);
        User otherDriver = seedUser("other-assigned-driver@fleetwise.test", UserRole.DRIVER, null);
        seedVehicle("PG-ASSIGNED", driver.getId(), null);
        seedVehicle("PG-OTHER", otherDriver.getId(), null);
        seedVehicle("PG-UNASSIGNED", null, null);

        String token = loginAndGetToken(driver.getEmail());

        mockMvc.perform(get("/api/vehicles/assigned")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].plateNumber").value("PG-ASSIGNED"))
                .andExpect(jsonPath("$[0].assignedDriverId").value(driver.getId().toString()));
    }

    @Test
    void rejectsDriverFuelAndRouteCreationForAnotherDriversVehicle() throws Exception {
        User driver = seedUser("creation-driver@fleetwise.test", UserRole.DRIVER, null);
        User otherDriver = seedUser("other-creation-driver@fleetwise.test", UserRole.DRIVER, null);
        Vehicle otherVehicle = seedVehicle("PG-CROSS-CREATE", otherDriver.getId(), null);
        String token = loginAndGetToken(driver.getEmail());

        String fuelPayload = """
                {
                  "vehicleId": "%s",
                  "logDate": "2026-11-20",
                  "litersFilled": 20.0,
                  "pricePerLiter": 70.0
                }
                """.formatted(otherVehicle.getId());

        mockMvc.perform(post("/api/fuel-logs")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(fuelPayload))
                .andExpect(status().isForbidden());

        String routePayload = """
                {
                  "vehicleId": "%s",
                  "tripDate": "2026-11-20",
                  "originLat": 13.7565,
                  "originLng": 121.0583,
                  "destinationLat": 13.9411,
                  "destinationLng": 121.1636
                }
                """.formatted(otherVehicle.getId());

        mockMvc.perform(post("/api/routes")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(routePayload))
                .andExpect(status().isForbidden());

        assertThat(fuelLogRepository.count()).isZero();
        assertThat(routeLogRepository.count()).isZero();
    }

    @Test
    void hidesAnotherDriversFuelAndRouteRecords() throws Exception {
        User driver = seedUser("reader-driver@fleetwise.test", UserRole.DRIVER, null);
        User otherDriver = seedUser("other-reader-driver@fleetwise.test", UserRole.DRIVER, null);
        Vehicle otherVehicle = seedVehicle("PG-CROSS-READ", otherDriver.getId(), null);
        FuelLog otherFuelLog = seedFuelLog(otherVehicle, otherDriver, null);
        RouteLog otherRouteLog = seedRouteLog(otherVehicle, otherDriver, null);
        String token = loginAndGetToken(driver.getEmail());

        mockMvc.perform(get("/api/fuel-logs/" + otherFuelLog.getId())
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/routes/" + otherRouteLog.getId())
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/fuel-logs")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(get("/api/routes")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    private User seedUser(String email, UserRole role, Instant createdAt) {
        User user = new User();
        user.setName(role.name());
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode("StrongPass123"));
        user.setRole(role);
        user.setCreatedAt(createdAt);
        return userRepository.saveAndFlush(user);
    }

    private Vehicle seedVehicle(String plateNumber, UUID assignedDriverId, Instant createdAt) {
        Vehicle vehicle = new Vehicle();
        vehicle.setPlateNumber(plateNumber);
        vehicle.setMake("Toyota");
        vehicle.setModel("Hilux");
        vehicle.setYear(2022);
        vehicle.setFuelType("DIESEL");
        vehicle.setTankCapacityLiters(new BigDecimal("70.00"));
        vehicle.setAssignedDriverId(assignedDriverId);
        vehicle.setCreatedAt(createdAt);
        return vehicleRepository.saveAndFlush(vehicle);
    }

    private FuelLog seedFuelLog(Vehicle vehicle, User driver, Instant createdAt) {
        FuelLog fuelLog = new FuelLog();
        fuelLog.setVehicleId(vehicle.getId());
        fuelLog.setDriverId(driver.getId());
        fuelLog.setLogDate(LocalDate.of(2026, 11, 20));
        fuelLog.setLitersFilled(new BigDecimal("42.25"));
        fuelLog.setPricePerLiter(new BigDecimal("70.00"));
        fuelLog.setTotalCost(new BigDecimal("2957.50"));
        fuelLog.setCreatedAt(createdAt);
        return fuelLogRepository.saveAndFlush(fuelLog);
    }

    private RouteLog seedRouteLog(Vehicle vehicle, User driver, Instant createdAt) {
        RouteLog routeLog = new RouteLog();
        routeLog.setVehicleId(vehicle.getId());
        routeLog.setDriverId(driver.getId());
        routeLog.setTripDate(LocalDate.of(2026, 11, 20));
        routeLog.setOriginLat(new BigDecimal("13.7565000"));
        routeLog.setOriginLng(new BigDecimal("121.0583000"));
        routeLog.setDestinationLat(new BigDecimal("13.9411000"));
        routeLog.setDestinationLng(new BigDecimal("121.1636000"));
        routeLog.setDistanceKm(new BigDecimal("25.00"));
        routeLog.setCreatedAt(createdAt);
        return routeLogRepository.saveAndFlush(routeLog);
    }

    private String loginAndGetToken(String email) throws Exception {
        String payload = """
                {
                  "email": "%s",
                  "password": "StrongPass123"
                }
                """.formatted(email);

        String response = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        JsonNode body = objectMapper.readTree(response);
        return body.get("token").asText();
    }
}
