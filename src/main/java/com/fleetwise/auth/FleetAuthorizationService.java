package com.fleetwise.auth;

import com.fleetwise.user.User;
import com.fleetwise.user.UserRepository;
import com.fleetwise.user.UserRole;
import com.fleetwise.vehicle.Vehicle;
import com.fleetwise.vehicle.VehicleRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class FleetAuthorizationService {

    private final UserRepository userRepository;
    private final VehicleRepository vehicleRepository;

    public User requireCurrentUser(String email) {
        return userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new EntityNotFoundException("Current user not found"));
    }

    public User requireDriverAccount(UUID driverId) {
        User driver = userRepository.findById(driverId)
                .orElseThrow(() -> new EntityNotFoundException("Driver not found"));
        if (driver.getRole() != UserRole.DRIVER) {
            throw new IllegalArgumentException("driverId must reference a DRIVER account");
        }
        return driver;
    }

    public UUID resolveDriverForRecordCreation(User currentUser, UUID requestedDriverId) {
        if (currentUser.getRole() == UserRole.DRIVER) {
            if (requestedDriverId != null && !requestedDriverId.equals(currentUser.getId())) {
                throw new AccessDeniedException("Access denied");
            }
            return currentUser.getId();
        }

        if (requestedDriverId == null) {
            throw new IllegalArgumentException("driverId is required for manager or administrator creation");
        }
        return requireDriverAccount(requestedDriverId).getId();
    }

    public Vehicle requireVehicleForRecordCreation(User currentUser, UUID vehicleId) {
        Vehicle vehicle = vehicleRepository.findById(vehicleId)
                .orElseThrow(() -> new EntityNotFoundException("Vehicle not found"));
        requireAssignedVehicleAccess(currentUser, vehicle);
        return vehicle;
    }

    public void requireAssignedVehicleAccess(User currentUser, Vehicle vehicle) {
        if (currentUser.getRole() == UserRole.DRIVER
                && !currentUser.getId().equals(vehicle.getAssignedDriverId())) {
            throw new AccessDeniedException("Access denied");
        }
    }
}
