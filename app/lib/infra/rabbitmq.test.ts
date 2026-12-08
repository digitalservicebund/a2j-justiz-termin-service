import { connect } from "amqplib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { connectRabbitMq, rabbitMqVhost } from "./rabbitmq.ts";

vi.mock("amqplib", () => ({ connect: vi.fn() }));

describe("connectRabbitMq", () => {
  beforeEach(() => {
    vi.stubEnv("SECRETS_FILE_PATH", "");
    vi.stubEnv("RABBITMQ_USER", "user");
    vi.stubEnv("RABBITMQ_PASSWORD", "pass");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  describe("outside production", () => {
    beforeEach(() => {
      vi.stubEnv("DEPLOYMENT_ENVIRONMENT", "staging");
      vi.stubEnv("RABBITMQ_URI", "amqps://broker.example.com:5671/client-vhost");
    });

    it("connects with the URI and the separate credentials", async () => {
      await connectRabbitMq();
      expect(connect).toHaveBeenLastCalledWith(
        "amqps://user:pass@broker.example.com:5671/client-vhost",
        { timeout: 5000 },
      );
    });

    it("uses the URI when no environment is set", async () => {
      vi.stubEnv("DEPLOYMENT_ENVIRONMENT", "");
      vi.stubEnv("RABBITMQ_URI", "amqp://localhost:5673");
      await connectRabbitMq();
      expect(connect).toHaveBeenLastCalledWith("amqp://user:pass@localhost:5673", {
        timeout: 5000,
      });
    });

    it("replaces credentials in the URI and encodes special characters", async () => {
      vi.stubEnv("RABBITMQ_URI", "amqps://old:old@broker.example.com/client-vhost");
      vi.stubEnv("RABBITMQ_PASSWORD", "p@ss:w/rd");
      await connectRabbitMq();
      expect(connect).toHaveBeenLastCalledWith(
        "amqps://user:p%40ss%3Aw%2Frd@broker.example.com/client-vhost",
        expect.anything(),
      );
    });

    it("ignores the separate host, port and vhost", async () => {
      vi.stubEnv("RABBITMQ_HOST", "other.example.com");
      await connectRabbitMq();
      expect(connect).toHaveBeenLastCalledWith(
        expect.stringContaining("@broker.example.com:5671/"),
        expect.anything(),
      );
    });

    it("throws when the URI is missing", () => {
      vi.stubEnv("RABBITMQ_URI", "");
      expect(() => connectRabbitMq()).toThrow('"RABBITMQ_URI"');
    });

    it("throws without repeating an invalid URI", () => {
      vi.stubEnv("RABBITMQ_URI", "not a url with secret-value");
      let thrown: unknown;
      try {
        connectRabbitMq();
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(Error);
      expect((thrown as Error).message).toBe("RABBITMQ_URI is not a valid URL");
      expect((thrown as Error).cause).toBeUndefined();
    });

    it("throws when the password is missing", () => {
      vi.stubEnv("RABBITMQ_PASSWORD", "");
      expect(() => connectRabbitMq()).toThrow('"RABBITMQ_PASSWORD"');
    });
  });

  describe("in production", () => {
    beforeEach(() => {
      vi.stubEnv("DEPLOYMENT_ENVIRONMENT", "production");
      vi.stubEnv("RABBITMQ_HOST", "localhost");
      vi.stubEnv("RABBITMQ_PORT", "5671");
      vi.stubEnv("RABBITMQ_VHOST", "/");
    });

    it("connects over TLS with the separate host, port and vhost", async () => {
      vi.stubEnv("RABBITMQ_URI", "amqp://ignored.example.com");
      await connectRabbitMq();
      expect(connect).toHaveBeenLastCalledWith(
        {
          protocol: "amqps",
          hostname: "localhost",
          port: 5671,
          vhost: "/",
          username: "user",
          password: "pass",
        },
        { timeout: 5000 },
      );
    });

    it("throws when the host is missing", () => {
      vi.stubEnv("RABBITMQ_HOST", "");
      expect(() => connectRabbitMq()).toThrow('"RABBITMQ_HOST"');
    });

    it("throws when the password is missing", () => {
      vi.stubEnv("RABBITMQ_PASSWORD", "");
      expect(() => connectRabbitMq()).toThrow('"RABBITMQ_PASSWORD"');
    });
  });
});

describe("rabbitMqVhost", () => {
  beforeEach(() => {
    vi.stubEnv("SECRETS_FILE_PATH", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("takes the vhost from the decoded path of the URI, without the rest of it", () => {
    vi.stubEnv("DEPLOYMENT_ENVIRONMENT", "staging");
    vi.stubEnv("RABBITMQ_URI", "amqps://user:secret@broker.example.com:5671/client%2Fvhost");
    expect(rabbitMqVhost()).toBe("client/vhost");
  });

  it("names the default vhost for a URI without a path, as amqplib does", () => {
    vi.stubEnv("DEPLOYMENT_ENVIRONMENT", "");
    vi.stubEnv("RABBITMQ_URI", "amqp://localhost:5673");
    expect(rabbitMqVhost()).toBe("/");
  });

  it("takes the separate vhost in production", () => {
    vi.stubEnv("DEPLOYMENT_ENVIRONMENT", "production");
    vi.stubEnv("RABBITMQ_VHOST", "prod-vhost");
    expect(rabbitMqVhost()).toBe("prod-vhost");
  });
});
