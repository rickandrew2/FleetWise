package com.fleetwise.weather;

import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;

import java.time.LocalDate;
import java.util.Optional;

@Configuration(proxyBeanMethods = false)
public class ExternalApiTestConfiguration {

    @Bean
    @Primary
    WeatherApiClient weatherApiClientTestStub(RestTemplateBuilder restTemplateBuilder) {
        return new StubWeatherApiClient(restTemplateBuilder);
    }

    static final class StubWeatherApiClient extends WeatherApiClient {

        private StubWeatherApiClient(RestTemplateBuilder restTemplateBuilder) {
            super(restTemplateBuilder);
        }

        @Override
        public Optional<WeatherSnapshot> fetchTripWeather(
                double latitude,
                double longitude,
                LocalDate tripDate) {
            return Optional.empty();
        }
    }
}
