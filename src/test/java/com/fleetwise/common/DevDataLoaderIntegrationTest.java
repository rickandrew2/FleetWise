package com.fleetwise.common;

import com.fleetwise.alert.AlertRepository;
import com.fleetwise.alert.AlertService;
import com.fleetwise.fuellog.FuelLogRepository;
import com.fleetwise.maintenance.MaintenanceScheduleRepository;
import com.fleetwise.route.RouteLogRepository;
import com.fleetwise.user.User;
import com.fleetwise.user.UserRepository;
import com.fleetwise.user.UserRole;
import com.fleetwise.vehicle.VehicleRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
class DevDataLoaderIntegrationTest {

    private DevDataLoader devDataLoader;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private VehicleRepository vehicleRepository;

    @Autowired
    private FuelLogRepository fuelLogRepository;

    @Autowired
    private RouteLogRepository routeLogRepository;

    @Autowired
    private AlertRepository alertRepository;

    @Autowired
    private AlertService alertService;

    @Autowired
    private MaintenanceScheduleRepository maintenanceScheduleRepository;

    @Autowired
    private ApplicationEventPublisher eventPublisher;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @BeforeEach
    void setUp() {
        cleanDatabase();

        devDataLoader = new DevDataLoader(
                userRepository,
                vehicleRepository,
                fuelLogRepository,
                routeLogRepository,
                alertRepository,
                alertService,
                maintenanceScheduleRepository,
                eventPublisher,
                passwordEncoder);
    }

    @AfterEach
    void tearDown() {
        cleanDatabase();
    }

    private void cleanDatabase() {
        alertRepository.deleteAll();
        maintenanceScheduleRepository.deleteAll();
        routeLogRepository.deleteAll();
        fuelLogRepository.deleteAll();
        vehicleRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void shouldSeedDevDataIdempotentlyAcrossRepeatedRuns() throws Exception {
        devDataLoader.run(new DefaultApplicationArguments(new String[0]));

        long userCountAfterFirstRun = userRepository.count();
        long vehicleCountAfterFirstRun = vehicleRepository.count();
        long fuelLogCountAfterFirstRun = fuelLogRepository.count();
        long routeLogCountAfterFirstRun = routeLogRepository.count();
        long alertCountAfterFirstRun = alertRepository.count();
        long maintenanceScheduleCountAfterFirstRun = maintenanceScheduleRepository.count();

        assertTrue(userCountAfterFirstRun > 0);
        assertTrue(vehicleCountAfterFirstRun > 0);
        assertTrue(fuelLogCountAfterFirstRun > 0);
        assertTrue(routeLogCountAfterFirstRun > 0);
        assertTrue(maintenanceScheduleCountAfterFirstRun > 0);

        devDataLoader.run(new DefaultApplicationArguments(new String[0]));

        assertEquals(userCountAfterFirstRun, userRepository.count());
        assertEquals(vehicleCountAfterFirstRun, vehicleRepository.count());
        assertEquals(fuelLogCountAfterFirstRun, fuelLogRepository.count());
        assertEquals(routeLogCountAfterFirstRun, routeLogRepository.count());
        assertEquals(alertCountAfterFirstRun, alertRepository.count());
        assertEquals(maintenanceScheduleCountAfterFirstRun, maintenanceScheduleRepository.count());
    }

    @Test
    void shouldNotResetExistingFixtureCredentialWithoutExplicitOptIn() throws Exception {
        devDataLoader.run(new DefaultApplicationArguments(new String[0]));
        User manager = userRepository.findByEmailIgnoreCase("manager@fleetwise.local").orElseThrow();
        String staleHash = passwordEncoder.encode("stale-fixture-credential");
        manager.setPasswordHash(staleHash);
        userRepository.saveAndFlush(manager);

        devDataLoader.run(new DefaultApplicationArguments(new String[0]));

        User unchangedManager = userRepository.findByEmailIgnoreCase("manager@fleetwise.local").orElseThrow();
        assertEquals(staleHash, unchangedManager.getPasswordHash());
    }

    @Test
    void shouldResetOnlyMismatchedPositivelyIdentifiedFixtureCredentialsWhenExplicitlyEnabled() throws Exception {
        devDataLoader.run(new DefaultApplicationArguments(new String[0]));
        User manager = userRepository.findByEmailIgnoreCase("manager@fleetwise.local").orElseThrow();
        String staleHash = passwordEncoder.encode("stale-fixture-credential");
        manager.setPasswordHash(staleHash);
        userRepository.saveAndFlush(manager);

        User nonFixture = new User();
        nonFixture.setId(UUID.randomUUID());
        nonFixture.setName("Unrelated User");
        nonFixture.setEmail("unrelated-user@fleetwise.test");
        nonFixture.setRole(UserRole.DRIVER);
        String nonFixtureHash = passwordEncoder.encode("unrelated-credential");
        nonFixture.setPasswordHash(nonFixtureHash);
        userRepository.saveAndFlush(nonFixture);

        ReflectionTestUtils.setField(devDataLoader, "resetFixtureCredentials", true);
        devDataLoader.run(new DefaultApplicationArguments(new String[0]));

        User refreshedManager = userRepository.findByEmailIgnoreCase("manager@fleetwise.local").orElseThrow();
        String configuredFixturePassword = (String) ReflectionTestUtils.getField(
                DevDataLoader.class, "DEFAULT_PASSWORD");
        assertNotEquals(staleHash, refreshedManager.getPasswordHash());
        assertTrue(passwordEncoder.matches(configuredFixturePassword, refreshedManager.getPasswordHash()));
        assertEquals(nonFixtureHash,
                userRepository.findByEmailIgnoreCase(nonFixture.getEmail()).orElseThrow().getPasswordHash());
        assertFalse(passwordEncoder.matches(configuredFixturePassword, nonFixtureHash));
    }
}
