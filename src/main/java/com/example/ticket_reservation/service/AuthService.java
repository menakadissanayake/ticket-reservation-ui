package com.example.ticket_reservation.service;

import com.example.ticket_reservation.dto.*;
import com.example.ticket_reservation.exception.ApiException;
import com.example.ticket_reservation.model.*;
import com.example.ticket_reservation.repository.UserRepository;
import com.example.ticket_reservation.repository.ReservationRepository;
import com.example.ticket_reservation.security.JwtService;

import lombok.RequiredArgsConstructor;

import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@RequiredArgsConstructor
public class AuthService {

        private final UserRepository userRepository;
        private final ReservationRepository reservationRepository;
        private final PasswordEncoder passwordEncoder;
        private final AuthenticationManager authenticationManager;
        private final JwtService jwtService;

        // ==============================
        // REGISTER USER
        // ==============================

        public UserResponse register(RegisterRequest request) {

                if (userRepository.existsByUsername(request.username())) {
                        throw new ApiException(
                                        HttpStatus.CONFLICT,
                                        "Username already exists");
                }

                Role requestedRole = request.role() == null
                                ? Role.CUSTOMER
                                : request.role();

                // Only administrators can create elevated roles.
                if (requestedRole != Role.CUSTOMER) {

                        AppUser actor = currentUser();

                        if (actor.getRole() != Role.ADMIN) {
                                throw new ApiException(
                                                HttpStatus.FORBIDDEN,
                                                "Only ADMIN can create other roles");
                        }
                }

                AppUser user = AppUser.builder()
                                .username(request.username())
                                .password(passwordEncoder.encode(request.password()))
                                .fullName(request.fullName())
                                .role(requestedRole)
                                .build();

                return toResponse(userRepository.save(user));
        }

        // ==============================
        // LOGIN
        // ==============================

        public AuthResponse login(LoginRequest request) {

                authenticationManager.authenticate(
                                new UsernamePasswordAuthenticationToken(
                                                request.username(),
                                                request.password()));

                AppUser user = userRepository
                                .findByUsername(request.username())
                                .orElseThrow(() -> new ApiException(
                                                HttpStatus.UNAUTHORIZED,
                                                "Invalid credentials"));

                return new AuthResponse(
                                jwtService.generateToken(user),
                                "Bearer",
                                jwtService.getExpirationMs(),
                                user.getUsername(),
                                user.getFullName(),
                                user.getRole());
        }

        // ==============================
        // CURRENT USER
        // ==============================

        public AppUser currentUser() {

                Authentication authentication = SecurityContextHolder.getContext()
                                .getAuthentication();

                if (authentication == null ||
                                !authentication.isAuthenticated()) {

                        throw new ApiException(
                                        HttpStatus.UNAUTHORIZED,
                                        "Authentication required");
                }

                return userRepository
                                .findByUsername(authentication.getName())
                                .orElseThrow(() -> new ApiException(
                                                HttpStatus.UNAUTHORIZED,
                                                "User not found"));
        }

        // ==============================
        // CHECK ADMIN
        // ==============================

        private AppUser requireAdmin() {

                AppUser actor = currentUser();

                if (actor.getRole() != Role.ADMIN) {
                        throw new ApiException(
                                        HttpStatus.FORBIDDEN,
                                        "Admin access required");
                }

                return actor;
        }

        // ==============================
        // GET CURRENT USER DETAILS
        // ==============================

        public UserResponse me() {

                return toResponse(currentUser());
        }

        // ==============================
        // LIST ALL USERS
        // ==============================

        public List<UserResponse> listUsers() {

                requireAdmin();

                return userRepository.findAll()
                                .stream()
                                .map(this::toResponse)
                                .toList();
        }

        // ==============================
        // UPDATE USER - LAB 09
        // ==============================

        public void updateUser(
                        String id,
                        UserUpdateRequest request,
                        String currentUsername) {

                AppUser actor = requireAdmin();

                AppUser user = userRepository.findById(id)
                                .orElseThrow(() -> new ApiException(
                                                HttpStatus.NOT_FOUND,
                                                "User not found"));

                // Prevent admin from removing own admin role.
                if (user.getUsername().equals(actor.getUsername())
                                && request.getRole() != Role.ADMIN) {

                        throw new ApiException(
                                        HttpStatus.CONFLICT,
                                        "You cannot remove your own admin role");
                }

                user.setFullName(request.getFullName());
                user.setRole(request.getRole());

                // Update password only when provided.
                if (request.getPassword() != null
                                && !request.getPassword().isBlank()) {

                        user.setPassword(
                                        passwordEncoder.encode(
                                                        request.getPassword()));
                }

                userRepository.save(user);
        }

        // ==============================
        // DELETE USER - LAB 09
        // ==============================

        public void deleteUser(
                        String id,
                        String currentUsername) {

                AppUser actor = requireAdmin();

                AppUser user = userRepository.findById(id)
                                .orElseThrow(() -> new ApiException(
                                                HttpStatus.NOT_FOUND,
                                                "User not found"));

                // Prevent admin from deleting own account.
                if (user.getUsername().equals(actor.getUsername())) {

                        throw new ApiException(
                                        HttpStatus.CONFLICT,
                                        "You cannot delete your own account");
                }

                // Check whether the user has confirmed reservations.
                boolean hasReservations = reservationRepository.existsByCustomerIdAndStatus(user.getId(),
                                ReservationStatus.CONFIRMED);

                if (hasReservations) {

                        throw new ApiException(
                                        HttpStatus.CONFLICT,
                                        "Cannot delete user with confirmed reservations");
                }

                userRepository.delete(user);
        }

        // ==============================
        // CONVERT USER TO RESPONSE
        // ==============================

        public UserResponse toResponse(AppUser user) {

                return new UserResponse(
                                user.getId(),
                                user.getUsername(),
                                user.getFullName(),
                                user.getRole());
        }
}
