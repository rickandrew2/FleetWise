package com.fleetwise.vehicle;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fleetwise.fuellog.FuelLogRepository;
import com.fleetwise.route.RouteLogRepository;
import com.fleetwise.user.User;
import com.fleetwise.user.UserRepository;
import com.fleetwise.user.UserRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class VehicleControllerIntegrationTest {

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
        private PasswordEncoder passwordEncoder;

        private User managerUser;
        private User driverUser;
        private User secondDriverUser;

        @BeforeEach
        void setUp() {
                routeLogRepository.deleteAll();
                fuelLogRepository.deleteAll();
                vehicleRepository.deleteAll();
                userRepository.deleteAll();
                managerUser = seedUser("manager@fleetwise.test", UserRole.FLEET_MANAGER);
                driverUser = seedUser("driver@fleetwise.test", UserRole.DRIVER);
                secondDriverUser = seedUser("driver2@fleetwise.test", UserRole.DRIVER);
                seedUser("admin@fleetwise.test", UserRole.ADMIN);
        }

        @Test
        void shouldEnforceVehicleEndpointAuthorizationAndCrud() throws Exception {
                mockMvc.perform(get("/api/vehicles"))
                                .andExpect(status().isUnauthorized());

                String driverToken = loginAndGetToken("driver@fleetwise.test", "StrongPass123");
                mockMvc.perform(get("/api/vehicles")
                                .header("Authorization", "Bearer " + driverToken))
                                .andExpect(status().isForbidden());

                String managerToken = loginAndGetToken("manager@fleetwise.test", "StrongPass123");
                String createPayload = """
                                {
                                  "plateNumber": "abc-123",
                                  "make": "Toyota",
                                  "model": "Hilux",
                                  "year": 2021,
                                  "fuelType": "Diesel",
                                  "tankCapacityLiters": 70.0,
                                  "epaVehicleId": null,
                                  "assignedDriverId": null
                                }
                                """;

                String createResponse = mockMvc.perform(post("/api/vehicles")
                                .header("Authorization", "Bearer " + managerToken)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(createPayload))
                                .andExpect(status().isCreated())
                                .andExpect(jsonPath("$.plateNumber").value("ABC-123"))
                                .andReturn()
                                .getResponse()
                                .getContentAsString();

                String vehicleId = objectMapper.readTree(createResponse).get("id").asText();

                mockMvc.perform(get("/api/vehicles")
                                .header("Authorization", "Bearer " + managerToken))
                                .andExpect(status().isOk())
                                .andExpect(jsonPath("$[0].id").value(vehicleId));

                mockMvc.perform(get("/api/vehicles/" + vehicleId)
                                .header("Authorization", "Bearer " + managerToken))
                                .andExpect(status().isOk())
                                .andExpect(jsonPath("$.make").value("Toyota"));

                mockMvc.perform(get("/api/vehicles/" + vehicleId + "/stats")
                                .header("Authorization", "Bearer " + managerToken))
                                .andExpect(status().isOk())
                                .andExpect(jsonPath("$.vehicleId").value(vehicleId))
                                .andExpect(jsonPath("$.totalFuelLogs").value(0))
                                .andExpect(jsonPath("$.totalTrips").value(0));

                String updatePayload = """
                                {
                                  "plateNumber": "abc-123",
                                  "make": "Toyota",
                                  "model": "Hilux GR",
                                  "year": 2022,
                                  "fuelType": "Diesel",
                                  "tankCapacityLiters": 75.0,
                                  "epaVehicleId": null,
                                  "assignedDriverId": null
                                }
                                """;

                mockMvc.perform(put("/api/vehicles/" + vehicleId)
                                .header("Authorization", "Bearer " + managerToken)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(updatePayload))
                                .andExpect(status().isOk())
                                .andExpect(jsonPath("$.model").value("Hilux GR"));

                mockMvc.perform(delete("/api/vehicles/" + vehicleId)
                                .header("Authorization", "Bearer " + managerToken))
                                .andExpect(status().isForbidden());

                String adminToken = loginAndGetToken("admin@fleetwise.test", "StrongPass123");
                mockMvc.perform(delete("/api/vehicles/" + vehicleId)
                                .header("Authorization", "Bearer " + adminToken))
                                .andExpect(status().isNoContent());
        }

        @Test
        void shouldReturnOnlyVehiclesAssignedToAuthenticatedDriver() throws Exception {
                seedVehicle("DRV-001", driverUser.getId());
                seedVehicle("DRV-002", secondDriverUser.getId());
                seedVehicle("UNASSIGNED", null);

                String driverToken = loginAndGetToken(driverUser.getEmail(), "StrongPass123");
                mockMvc.perform(get("/api/vehicles/assigned")
                                .header("Authorization", "Bearer " + driverToken))
                                .andExpect(status().isOk())
                                .andExpect(jsonPath("$.length()").value(1))
                                .andExpect(jsonPath("$[0].plateNumber").value("DRV-001"))
                                .andExpect(jsonPath("$[0].assignedDriverId").value(driverUser.getId().toString()));

                String managerToken = loginAndGetToken(managerUser.getEmail(), "StrongPass123");
                mockMvc.perform(get("/api/vehicles/assigned")
                                .header("Authorization", "Bearer " + managerToken))
                                .andExpect(status().isForbidden());
        }

        @Test
        void shouldRejectVehicleAssignmentToMissingOrNonDriverUser() throws Exception {
                String managerToken = loginAndGetToken(managerUser.getEmail(), "StrongPass123");

                mockMvc.perform(post("/api/vehicles")
                                .header("Authorization", "Bearer " + managerToken)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(vehiclePayload("ROLE-001", managerUser.getId())))
                                .andExpect(status().isBadRequest())
                                .andExpect(jsonPath("$.message").value("driverId must reference a DRIVER account"));

                mockMvc.perform(post("/api/vehicles")
                                .header("Authorization", "Bearer " + managerToken)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(vehiclePayload("MISSING-001", UUID.randomUUID())))
                                .andExpect(status().isNotFound())
                                .andExpect(jsonPath("$.message").value("Driver not found"));
        }

        private User seedUser(String email, UserRole role) {
                User user = new User();
                user.setName(role.name());
                user.setEmail(email);
                user.setPasswordHash(passwordEncoder.encode("StrongPass123"));
                user.setRole(role);
                return userRepository.save(user);
        }

        private Vehicle seedVehicle(String plateNumber, UUID assignedDriverId) {
                Vehicle vehicle = new Vehicle();
                vehicle.setPlateNumber(plateNumber);
                vehicle.setMake("Toyota");
                vehicle.setModel("Hilux");
                vehicle.setYear(2022);
                vehicle.setAssignedDriverId(assignedDriverId);
                return vehicleRepository.save(vehicle);
        }

        private String vehiclePayload(String plateNumber, UUID assignedDriverId) {
                return """
                                {
                                  "plateNumber": "%s",
                                  "make": "Toyota",
                                  "model": "Hilux",
                                  "year": 2022,
                                  "assignedDriverId": "%s"
                                }
                                """.formatted(plateNumber, assignedDriverId);
        }

        private String loginAndGetToken(String email, String password) throws Exception {
                String payload = """
                                {
                                  "email": "%s",
                                  "password": "%s"
                                }
                                """.formatted(email, password);

                String response = mockMvc.perform(post("/api/auth/login")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(payload))
                                .andExpect(status().isOk())
                                .andReturn()
                                .getResponse()
                                .getContentAsString();

                JsonNode jsonNode = objectMapper.readTree(response);
                return jsonNode.get("token").asText();
        }
}
