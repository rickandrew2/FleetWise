package com.fleetwise.postgres;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fleetwise.alert.AlertRepository;
import com.fleetwise.fuellog.FuelLog;
import com.fleetwise.fuellog.FuelLogRepository;
import com.fleetwise.maintenance.MaintenanceSchedule;
import com.fleetwise.maintenance.MaintenanceScheduleRepository;
import com.fleetwise.maintenance.MaintenanceAlertService;
import com.fleetwise.maintenance.MaintenanceAlertWriter;
import com.fleetwise.maintenance.MaintenanceService;
import com.fleetwise.maintenance.MaintenanceServiceRecord;
import com.fleetwise.maintenance.MaintenanceServiceRecordRepository;
import com.fleetwise.maintenance.OdometerSnapshotResolver;
import com.fleetwise.maintenance.dto.MaintenanceActivationRequest;
import com.fleetwise.maintenance.dto.MaintenanceCompletionRequest;
import com.fleetwise.maintenance.dto.MaintenanceScheduleUpdateRequest;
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
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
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
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.nullable;
import static org.mockito.Mockito.doAnswer;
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
    private MaintenanceServiceRecordRepository maintenanceServiceRecordRepository;

    @Autowired
    private MaintenanceScheduleRepository maintenanceScheduleRepository;

    @Autowired
    private MaintenanceAlertService maintenanceAlertService;

    @SpyBean
    private MaintenanceAlertWriter maintenanceAlertWriter;

    @SpyBean
    private OdometerSnapshotResolver odometerSnapshotResolver;

    @Autowired
    private MaintenanceService maintenanceService;

    @Autowired
    private VehicleRepository vehicleRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @BeforeEach
    void cleanDatabase() {
        alertRepository.deleteAll();
        maintenanceServiceRecordRepository.deleteAll();
        maintenanceScheduleRepository.deleteAll();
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
        assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("12");
        assertThat(flyway.info().applied()).hasSize(12);
        assertThat(entityManagerFactory.isOpen()).isTrue();
        assertThat(jdbcTemplate.queryForObject("select current_database()", String.class)).isEqualTo("fleetwise_it");
    }

    @Test
    void persistsMaintenanceDecimalsTimestampsAndVersionWithPostgresTypes() {
        Instant persistedInstant = Instant.parse("2026-11-21T09:10:11.123456Z");
        User manager = seedUser("maintenance-manager@fleetwise.test", UserRole.FLEET_MANAGER, persistedInstant);
        Vehicle vehicle = seedVehicle("PG-MAINT-TYPE", null, persistedInstant);

        MaintenanceSchedule schedule = seedMaintenanceSchedule(
                vehicle,
                manager,
                "OIL_CHANGE",
                persistedInstant);

        MaintenanceServiceRecord serviceRecord = new MaintenanceServiceRecord();
        serviceRecord.setScheduleId(schedule.getId());
        serviceRecord.setServiceDate(LocalDate.of(2026, 11, 21));
        serviceRecord.setOdometerKm(new BigDecimal("12345678.90"));
        serviceRecord.setServiceCost(new BigDecimal("1234567890.12"));
        serviceRecord.setProvider("FleetWise Test Workshop");
        serviceRecord.setNotes("PostgreSQL decimal and timestamp verification");
        serviceRecord.setCompletedBy(manager.getId());
        serviceRecord.setCreatedAt(persistedInstant);
        serviceRecord = maintenanceServiceRecordRepository.saveAndFlush(serviceRecord);

        entityManager.clear();

        MaintenanceSchedule reloadedSchedule = maintenanceScheduleRepository.findById(schedule.getId()).orElseThrow();
        MaintenanceServiceRecord reloadedRecord = maintenanceServiceRecordRepository.findById(serviceRecord.getId())
                .orElseThrow();

        assertThat(reloadedSchedule.getIntervalKm()).isEqualByComparingTo("5000.00");
        assertThat(reloadedSchedule.getNextDueOdometerKm()).isEqualByComparingTo("55000.00");
        assertThat(reloadedSchedule.getDueSoonKm()).isEqualByComparingTo("1000.00");
        assertThat(reloadedSchedule.getVersion()).isZero();
        assertThat(reloadedSchedule.getCreatedAt()).isEqualTo(persistedInstant);
        assertThat(reloadedSchedule.getUpdatedAt()).isEqualTo(persistedInstant);
        assertThat(reloadedRecord.getOdometerKm()).isEqualByComparingTo("12345678.90");
        assertThat(reloadedRecord.getServiceCost()).isEqualByComparingTo("1234567890.12");
        assertThat(reloadedRecord.getCreatedAt()).isEqualTo(persistedInstant);
    }

    @Test
    void enforcesMaintenanceForeignKeys() {
        User manager = seedUser("maintenance-fk-manager@fleetwise.test", UserRole.FLEET_MANAGER, null);
        Vehicle vehicle = seedVehicle("PG-MAINT-FK", null, null);
        MaintenanceSchedule schedule = seedMaintenanceSchedule(vehicle, manager, "BRAKE_INSPECTION", null);

        assertThatThrownBy(() -> jdbcTemplate.update("""
                insert into maintenance_schedules
                    (id, vehicle_id, maintenance_code, title, interval_days, next_due_date,
                     due_soon_days, due_soon_km, active, version, created_by, created_at, updated_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID(), UUID.randomUUID(), "MISSING_VEHICLE", "Missing vehicle",
                180, LocalDate.of(2027, 5, 20), 30, new BigDecimal("1000.00"), true, 0L,
                manager.getId(), Timestamp.from(Instant.now()), Timestamp.from(Instant.now())))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbcTemplate.update("""
                insert into maintenance_service_records
                    (id, schedule_id, service_date, completed_by, created_at)
                values (?, ?, ?, ?, ?)
                """, UUID.randomUUID(), UUID.randomUUID(), LocalDate.of(2026, 11, 21), manager.getId(),
                Timestamp.from(Instant.now())))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbcTemplate.update("""
                insert into maintenance_service_records
                    (id, schedule_id, service_date, completed_by, created_at)
                values (?, ?, ?, ?, ?)
                """, UUID.randomUUID(), schedule.getId(), LocalDate.of(2026, 11, 21), UUID.randomUUID(),
                Timestamp.from(Instant.now())))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbcTemplate.update("""
                insert into alerts
                    (id, alert_type, message, is_read, triggered_at, maintenance_schedule_id)
                values (?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID(), "MAINTENANCE_DUE", "Missing schedule", false,
                Timestamp.from(Instant.now()), UUID.randomUUID()))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void enforcesMaintenanceUniquenessAndCheckConstraints() {
        User manager = seedUser("maintenance-constraint-manager@fleetwise.test", UserRole.FLEET_MANAGER, null);
        Vehicle vehicle = seedVehicle("PG-MAINT-CHECK", null, null);
        MaintenanceSchedule schedule = seedMaintenanceSchedule(vehicle, manager, "TIRE_ROTATION", null);

        assertThatThrownBy(() -> seedMaintenanceSchedule(vehicle, manager, "TIRE_ROTATION", null))
                .isInstanceOf(DataIntegrityViolationException.class);

        MaintenanceServiceRecord firstRecord = new MaintenanceServiceRecord();
        firstRecord.setScheduleId(schedule.getId());
        firstRecord.setServiceDate(LocalDate.of(2026, 11, 21));
        firstRecord.setCompletedBy(manager.getId());
        maintenanceServiceRecordRepository.saveAndFlush(firstRecord);

        MaintenanceServiceRecord duplicateRecord = new MaintenanceServiceRecord();
        duplicateRecord.setScheduleId(schedule.getId());
        duplicateRecord.setServiceDate(firstRecord.getServiceDate());
        duplicateRecord.setCompletedBy(manager.getId());
        assertThatThrownBy(() -> maintenanceServiceRecordRepository.saveAndFlush(duplicateRecord))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> insertMaintenanceSchedule(
                vehicle.getId(), manager.getId(), "NO_RECURRENCE", null, null, null, null, 30,
                new BigDecimal("1000.00")))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> insertMaintenanceSchedule(
                vehicle.getId(), manager.getId(), "MISSING_DATE", 180, null, null, null, 30,
                new BigDecimal("1000.00")))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> insertMaintenanceSchedule(
                vehicle.getId(), manager.getId(), "ORPHAN_DATE", null, null,
                LocalDate.of(2027, 5, 20), null, 30, new BigDecimal("1000.00")))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> insertMaintenanceSchedule(
                vehicle.getId(), manager.getId(), "MISSING_ODOMETER", null, new BigDecimal("5000.00"),
                null, null, 30, new BigDecimal("1000.00")))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> insertMaintenanceSchedule(
                vehicle.getId(), manager.getId(), "ORPHAN_ODOMETER", null, null,
                null, new BigDecimal("55000.00"), 30, new BigDecimal("1000.00")))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> insertMaintenanceSchedule(
                vehicle.getId(), manager.getId(), "NEGATIVE_THRESHOLD", 180, null,
                LocalDate.of(2027, 5, 20), null, -1, new BigDecimal("1000.00")))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbcTemplate.update("""
                insert into maintenance_service_records
                    (id, schedule_id, service_date, odometer_km, completed_by, created_at)
                values (?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID(), schedule.getId(), LocalDate.of(2026, 11, 22),
                new BigDecimal("-0.01"), manager.getId(), Timestamp.from(Instant.now())))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbcTemplate.update("""
                insert into maintenance_service_records
                    (id, schedule_id, service_date, service_cost, completed_by, created_at)
                values (?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID(), schedule.getId(), LocalDate.of(2026, 11, 23),
                new BigDecimal("-0.01"), manager.getId(), Timestamp.from(Instant.now())))
                .isInstanceOf(DataIntegrityViolationException.class);

        jdbcTemplate.update("""
                insert into alerts
                    (id, alert_type, message, is_read, triggered_at, deduplication_key)
                values (?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID(), "MAINTENANCE_DUE", "First deduplicated alert", false,
                Timestamp.from(Instant.now()), "maintenance-cycle:test");

        assertThatThrownBy(() -> jdbcTemplate.update("""
                insert into alerts
                    (id, alert_type, message, is_read, triggered_at, deduplication_key)
                values (?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID(), "MAINTENANCE_DUE", "Duplicate deduplicated alert", false,
                Timestamp.from(Instant.now()), "maintenance-cycle:test"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsStaleMaintenanceScheduleUpdatesThroughOptimisticLocking() {
        User manager = seedUser("maintenance-lock-manager@fleetwise.test", UserRole.FLEET_MANAGER, null);
        Vehicle vehicle = seedVehicle("PG-MAINT-LOCK", null, null);
        MaintenanceSchedule schedule = seedMaintenanceSchedule(vehicle, manager, "GENERAL_SERVICE", null);

        EntityManager firstEntityManager = entityManagerFactory.createEntityManager();
        EntityManager secondEntityManager = entityManagerFactory.createEntityManager();
        try {
            firstEntityManager.getTransaction().begin();
            secondEntityManager.getTransaction().begin();

            MaintenanceSchedule firstCopy = firstEntityManager.find(MaintenanceSchedule.class, schedule.getId());
            MaintenanceSchedule staleCopy = secondEntityManager.find(MaintenanceSchedule.class, schedule.getId());

            firstCopy.setTitle("General service updated first");
            firstEntityManager.getTransaction().commit();

            staleCopy.setTitle("Stale general service update");
            assertThatThrownBy(() -> secondEntityManager.getTransaction().commit())
                    .isInstanceOf(jakarta.persistence.RollbackException.class);
        } finally {
            if (firstEntityManager.getTransaction().isActive()) {
                firstEntityManager.getTransaction().rollback();
            }
            if (secondEntityManager.getTransaction().isActive()) {
                secondEntityManager.getTransaction().rollback();
            }
            firstEntityManager.close();
            secondEntityManager.close();
        }
    }

    @Test
    void deduplicatesConcurrentMaintenanceAlertsAndCompletesAtomically() throws Exception {
        User manager = seedUser("maintenance-cycle-manager@fleetwise.test", UserRole.FLEET_MANAGER, null);
        User driver = seedUser("maintenance-cycle-driver@fleetwise.test", UserRole.DRIVER, null);
        Vehicle vehicle = seedVehicle("PG-MAINT-CYCLE", driver.getId(), null);
        MaintenanceSchedule schedule = seedMaintenanceSchedule(vehicle, manager, "CONCURRENT_CYCLE", null);
        schedule.setIntervalKm(null);
        schedule.setNextDueOdometerKm(null);
        schedule.setNextDueDate(LocalDate.now());
        schedule = maintenanceScheduleRepository.saveAndFlush(schedule);

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = executor.submit(() -> maintenanceAlertService.evaluateVehicle(vehicle.getId()));
            Future<?> second = executor.submit(() -> maintenanceAlertService.evaluateVehicle(vehicle.getId()));
            first.get();
            second.get();
        } finally {
            executor.shutdownNow();
        }

        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).hasSize(1);

        maintenanceService.completeSchedule(
                manager.getEmail(),
                schedule.getId(),
                new MaintenanceCompletionRequest(
                        schedule.getVersion(),
                        LocalDate.now(),
                        null,
                        1500.0,
                        "PostgreSQL Workshop",
                        "Concurrent-cycle completion"));

        assertThat(maintenanceServiceRecordRepository
                .findAllByScheduleIdOrderByServiceDateDescCreatedAtDesc(schedule.getId())).hasSize(1);
        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).isEmpty();
        MaintenanceSchedule completed = maintenanceScheduleRepository.findById(schedule.getId()).orElseThrow();
        assertThat(completed.getNextDueDate()).isEqualTo(LocalDate.now().plusDays(180));
        assertThat(completed.getVersion()).isEqualTo(schedule.getVersion() + 1);
    }

    @Test
    void skipsStaleAlertWhenEvaluationRacesWithCompletion() throws Exception {
        User manager = seedUser("maintenance-race-complete-manager@fleetwise.test", UserRole.FLEET_MANAGER, null);
        Vehicle vehicle = seedVehicle("PG-RACE-COMPLETE", null, null);
        MaintenanceSchedule schedule = seedDateOnlyDueSchedule(vehicle, manager, "RACE_COMPLETE");
        AlertWriteGate gate = pauseNextAlertWrite();

        ExecutorService executor = Executors.newSingleThreadExecutor();
        Future<?> evaluation = executor.submit(() -> maintenanceAlertService.evaluateVehicle(vehicle.getId()));
        try {
            assertThat(gate.entered().await(10, TimeUnit.SECONDS)).isTrue();
            maintenanceService.completeSchedule(
                    manager.getEmail(),
                    schedule.getId(),
                    new MaintenanceCompletionRequest(
                            schedule.getVersion(), LocalDate.now(), null, null, null, null));
        } finally {
            gate.release().countDown();
            executor.shutdown();
        }
        evaluation.get(10, TimeUnit.SECONDS);

        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).isEmpty();
        assertThat(maintenanceServiceRecordRepository
                .findAllByScheduleIdOrderByServiceDateDescCreatedAtDesc(schedule.getId())).hasSize(1);
        MaintenanceSchedule completed = maintenanceScheduleRepository.findById(schedule.getId()).orElseThrow();
        assertThat(completed.getNextDueDate()).isEqualTo(LocalDate.now().plusDays(180));
    }

    @Test
    void skipsStaleAlertWhenEvaluationRacesWithDeactivation() throws Exception {
        User manager = seedUser("maintenance-race-deactivate-manager@fleetwise.test", UserRole.FLEET_MANAGER, null);
        Vehicle vehicle = seedVehicle("PG-RACE-DEACTIVATE", null, null);
        MaintenanceSchedule schedule = seedDateOnlyDueSchedule(vehicle, manager, "RACE_DEACTIVATE");
        AlertWriteGate gate = pauseNextAlertWrite();

        ExecutorService executor = Executors.newSingleThreadExecutor();
        Future<?> evaluation = executor.submit(() -> maintenanceAlertService.evaluateVehicle(vehicle.getId()));
        try {
            assertThat(gate.entered().await(10, TimeUnit.SECONDS)).isTrue();
            maintenanceService.setActive(
                    manager.getEmail(),
                    schedule.getId(),
                    new MaintenanceActivationRequest(schedule.getVersion(), false));
        } finally {
            gate.release().countDown();
            executor.shutdown();
        }
        evaluation.get(10, TimeUnit.SECONDS);

        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).isEmpty();
        assertThat(maintenanceScheduleRepository.findById(schedule.getId()).orElseThrow().getActive()).isFalse();
    }

    @Test
    void skipsStaleAlertWhenEvaluationRacesWithRescheduling() throws Exception {
        User manager = seedUser("maintenance-race-reschedule-manager@fleetwise.test", UserRole.FLEET_MANAGER, null);
        Vehicle vehicle = seedVehicle("PG-RACE-RESCHEDULE", null, null);
        MaintenanceSchedule schedule = seedDateOnlyDueSchedule(vehicle, manager, "RACE_RESCHEDULE");
        LocalDate rescheduledDate = LocalDate.now().plusDays(90);
        AlertWriteGate gate = pauseNextAlertWrite();

        ExecutorService executor = Executors.newSingleThreadExecutor();
        Future<?> evaluation = executor.submit(() -> maintenanceAlertService.evaluateVehicle(vehicle.getId()));
        try {
            assertThat(gate.entered().await(10, TimeUnit.SECONDS)).isTrue();
            maintenanceService.updateSchedule(
                    manager.getEmail(),
                    schedule.getId(),
                    new MaintenanceScheduleUpdateRequest(
                            schedule.getVersion(), "Rescheduled maintenance", 180, null,
                            rescheduledDate, null, 30, 1000.0));
        } finally {
            gate.release().countDown();
            executor.shutdown();
        }
        evaluation.get(10, TimeUnit.SECONDS);

        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).isEmpty();
        assertThat(maintenanceScheduleRepository.findById(schedule.getId()).orElseThrow().getNextDueDate())
                .isEqualTo(rescheduledDate);
    }

    @Test
    void rollsBackLosingConcurrentCompletionWithoutPartialHistoryOrAlertChanges() throws Exception {
        User manager = seedUser("maintenance-concurrent-completion-manager@fleetwise.test", UserRole.FLEET_MANAGER, null);
        Vehicle vehicle = seedVehicle("PG-CONCUR-COMP", null, null);
        MaintenanceSchedule schedule = seedMaintenanceSchedule(vehicle, manager, "CONCURRENT_COMPLETE", null);
        schedule.setNextDueDate(LocalDate.now());
        maintenanceScheduleRepository.saveAndFlush(schedule);
        maintenanceAlertService.evaluateVehicle(vehicle.getId());
        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).hasSize(1);
        long originalVersion = maintenanceScheduleRepository.findById(schedule.getId()).orElseThrow().getVersion();

        CountDownLatch bothCompletionsReady = new CountDownLatch(2);
        AtomicInteger completionResolutionCalls = new AtomicInteger();
        doAnswer(invocation -> {
            if (completionResolutionCalls.incrementAndGet() <= 2) {
                bothCompletionsReady.countDown();
                if (!bothCompletionsReady.await(10, TimeUnit.SECONDS)) {
                    throw new AssertionError("Concurrent completions did not reach the validation boundary");
                }
            }
            return invocation.callRealMethod();
        }).when(odometerSnapshotResolver).resolve(eq(vehicle.getId()), any(LocalDate.class));

        LocalDate today = LocalDate.now();
        ExecutorService executor = Executors.newFixedThreadPool(2);
        Future<Throwable> first = executor.submit(() -> completionFailure(
                manager.getEmail(), schedule.getId(), originalVersion, today, 50000.0));
        Future<Throwable> second = executor.submit(() -> completionFailure(
                manager.getEmail(), schedule.getId(), originalVersion, today.minusDays(1), 51000.0));
        Throwable firstFailure;
        Throwable secondFailure;
        try {
            firstFailure = first.get(15, TimeUnit.SECONDS);
            secondFailure = second.get(15, TimeUnit.SECONDS);
        } finally {
            executor.shutdownNow();
        }

        assertThat(Stream.of(firstFailure, secondFailure).filter(java.util.Objects::isNull).count())
                .as("completion outcomes: first=%s, second=%s",
                        describeFailure(firstFailure), describeFailure(secondFailure))
                .isEqualTo(1);
        assertThat(Stream.of(firstFailure, secondFailure).filter(java.util.Objects::nonNull).count()).isEqualTo(1);
        Throwable losingFailure = firstFailure == null ? secondFailure : firstFailure;
        assertThat(losingFailure).isInstanceOf(ObjectOptimisticLockingFailureException.class);

        List<MaintenanceServiceRecord> history = maintenanceServiceRecordRepository
                .findAllByScheduleIdOrderByServiceDateDescCreatedAtDesc(schedule.getId());
        assertThat(history).hasSize(1);
        MaintenanceSchedule completed = maintenanceScheduleRepository.findById(schedule.getId()).orElseThrow();
        assertThat(completed.getVersion()).isEqualTo(originalVersion + 1);
        assertThat(completed.getNextDueDate()).isEqualTo(history.getFirst().getServiceDate().plusDays(180));
        assertThat(completed.getNextDueOdometerKm())
                .isEqualByComparingTo(history.getFirst().getOdometerKm().add(new BigDecimal("5000.00")));
        assertThat(alertRepository.findAllByMaintenanceScheduleIdAndResolvedAtIsNull(schedule.getId())).isEmpty();
        assertThat(alertRepository.findAll().stream()
                .filter(alert -> schedule.getId().equals(alert.getMaintenanceScheduleId())))
                .singleElement()
                .satisfies(alert -> {
                    assertThat(alert.getResolvedAt()).isNotNull();
                    assertThat(alert.getDeduplicationKey()).contains(":resolved:");
                });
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

    private MaintenanceSchedule seedMaintenanceSchedule(
            Vehicle vehicle,
            User creator,
            String maintenanceCode,
            Instant persistedInstant) {
        MaintenanceSchedule schedule = new MaintenanceSchedule();
        schedule.setVehicleId(vehicle.getId());
        schedule.setMaintenanceCode(maintenanceCode);
        schedule.setTitle(maintenanceCode.replace('_', ' '));
        schedule.setIntervalDays(180);
        schedule.setIntervalKm(new BigDecimal("5000.00"));
        schedule.setNextDueDate(LocalDate.of(2027, 5, 20));
        schedule.setNextDueOdometerKm(new BigDecimal("55000.00"));
        schedule.setDueSoonDays(30);
        schedule.setDueSoonKm(new BigDecimal("1000.00"));
        schedule.setActive(true);
        schedule.setCreatedBy(creator.getId());
        schedule.setCreatedAt(persistedInstant);
        schedule.setUpdatedAt(persistedInstant);
        return maintenanceScheduleRepository.saveAndFlush(schedule);
    }

    private MaintenanceSchedule seedDateOnlyDueSchedule(
            Vehicle vehicle,
            User creator,
            String maintenanceCode) {
        MaintenanceSchedule schedule = seedMaintenanceSchedule(vehicle, creator, maintenanceCode, null);
        schedule.setIntervalKm(null);
        schedule.setNextDueOdometerKm(null);
        schedule.setNextDueDate(LocalDate.now());
        return maintenanceScheduleRepository.saveAndFlush(schedule);
    }

    private AlertWriteGate pauseNextAlertWrite() {
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        AtomicBoolean firstInvocation = new AtomicBoolean(true);
        doAnswer(invocation -> {
            if (firstInvocation.getAndSet(false)) {
                entered.countDown();
                if (!release.await(10, TimeUnit.SECONDS)) {
                    throw new AssertionError("Timed out waiting to release maintenance alert evaluation");
                }
            }
            return invocation.callRealMethod();
        }).when(maintenanceAlertWriter).createOrFind(
                any(UUID.class), nullable(UUID.class), any(), any(), anyString());
        return new AlertWriteGate(entered, release);
    }

    private Throwable completionFailure(
            String managerEmail,
            UUID scheduleId,
            long version,
            LocalDate serviceDate,
            double odometerKm) {
        try {
            maintenanceService.completeSchedule(
                    managerEmail,
                    scheduleId,
                    new MaintenanceCompletionRequest(version, serviceDate, odometerKm, null, null, null));
            return null;
        } catch (Throwable failure) {
            return failure;
        }
    }

    private String describeFailure(Throwable failure) {
        return failure == null
                ? "success"
                : failure.getClass().getSimpleName() + ": " + failure.getMessage();
    }

    private record AlertWriteGate(CountDownLatch entered, CountDownLatch release) {
    }

    private void insertMaintenanceSchedule(
            UUID vehicleId,
            UUID creatorId,
            String maintenanceCode,
            Integer intervalDays,
            BigDecimal intervalKm,
            LocalDate nextDueDate,
            BigDecimal nextDueOdometerKm,
            Integer dueSoonDays,
            BigDecimal dueSoonKm) {
        jdbcTemplate.update("""
                insert into maintenance_schedules
                    (id, vehicle_id, maintenance_code, title, interval_days, interval_km,
                     next_due_date, next_due_odometer_km, due_soon_days, due_soon_km,
                     active, version, created_by, created_at, updated_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID(), vehicleId, maintenanceCode, maintenanceCode,
                intervalDays, intervalKm, nextDueDate, nextDueOdometerKm, dueSoonDays, dueSoonKm,
                true, 0L, creatorId, Timestamp.from(Instant.now()), Timestamp.from(Instant.now()));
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
