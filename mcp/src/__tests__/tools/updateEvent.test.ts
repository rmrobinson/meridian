import { describe, it, expect, vi, beforeEach } from "vitest";
import { ClientError, Status } from "nice-grpc-common";
import { EventType, Visibility } from "../../../proto-gen/meridian/v1/timeline.js";

vi.mock("../../client.js", () => ({
  client: { getEvent: vi.fn(), updateEvent: vi.fn() },
}));

import { client } from "../../client.js";
import { updateEvent } from "../../tools/updateEvent.js";

const mockGetEvent = vi.mocked(client.getEvent);
const mockUpdateEvent = vi.mocked(client.updateEvent);

const baseResponseEvent = {
  id: "evt-1",
  familyId: "spine",
  lineKey: "",
  parentLineKey: "",
  type: EventType.EVENT_TYPE_POINT,
  title: "Updated",
  label: "",
  icon: "",
  date: "",
  startDate: "",
  endDate: "",
  location: undefined,
  externalUrl: "",
  heroImageUrl: "",
  metadata: "",
  visibility: Visibility.VISIBILITY_PERSONAL,
  sourceService: "",
  sourceEventId: "",
  canonicalId: "",
  photos: [],
  description: "",
  endIcon: "",
};

const existingEvent = {
  ...baseResponseEvent,
  familyId: "employment",
  lineKey: "acme",
  type: EventType.EVENT_TYPE_SPAN,
  title: "Original",
  description: "Existing description",
  startDate: "2020-01-01",
  location: { label: "HQ", lat: 1, lng: 2 },
  visibility: Visibility.VISIBILITY_FRIENDS,
};

describe("updateEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetEvent.mockResolvedValue({ event: { ...existingEvent } });
    mockUpdateEvent.mockResolvedValue({ event: { ...baseResponseEvent } });
  });

  it("preserves existing values for all omitted optional fields", async () => {
    await updateEvent({ id: "evt-1" });
    expect(mockGetEvent).toHaveBeenCalledWith({ id: "evt-1" });
    expect(mockUpdateEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "evt-1",
        familyId: "employment",
        lineKey: "acme",
        type: EventType.EVENT_TYPE_SPAN,
        title: "Original",
        description: "Existing description",
        startDate: "2020-01-01",
        location: { label: "HQ", lat: 1, lng: 2 },
        visibility: Visibility.VISIBILITY_FRIENDS,
      })
    );
  });

  it("overrides only the supplied fields", async () => {
    await updateEvent({ id: "evt-1", title: "New Title" });
    expect(mockUpdateEvent).toHaveBeenCalledWith(
      expect.objectContaining({ title: "New Title", description: "Existing description" })
    );
  });

  it("returns not found without updating when the event does not exist", async () => {
    mockGetEvent.mockResolvedValue({ event: undefined });
    const result = await updateEvent({ id: "missing" });
    expect(result).toBe("Event missing not found.");
    expect(mockUpdateEvent).not.toHaveBeenCalled();
  });

  it("includes location object when location fields are provided", async () => {
    await updateEvent({ id: "evt-1", location_label: "Office", location_lat: 10, location_lng: 20 });
    expect(mockUpdateEvent).toHaveBeenCalledWith(
      expect.objectContaining({ location: { label: "Office", lat: 10, lng: 20 } })
    );
  });

  it("sends location as undefined when neither the caller nor the event has one", async () => {
    mockGetEvent.mockResolvedValue({ event: { ...existingEvent, location: undefined } });
    await updateEvent({ id: "evt-1" });
    expect(mockUpdateEvent).toHaveBeenCalledWith(
      expect.objectContaining({ location: undefined })
    );
  });

  it("returns the updated event id and title", async () => {
    mockUpdateEvent.mockResolvedValue({ event: { ...baseResponseEvent, id: "evt-1", title: "Renamed" } });
    const result = await updateEvent({ id: "evt-1", title: "Renamed" });
    expect(result).toBe("Updated event: [evt-1] Renamed");
  });

  it("returns a fallback message when response has no event", async () => {
    mockUpdateEvent.mockResolvedValue({ event: undefined });
    const result = await updateEvent({ id: "evt-1" });
    expect(result).toContain("no event data returned");
  });

  it("returns mapped error string on gRPC error", async () => {
    mockUpdateEvent.mockRejectedValue(
      new ClientError("/foo/UpdateEvent", Status.NOT_FOUND, "event not found")
    );
    const result = await updateEvent({ id: "missing" });
    expect(result).toBe("Not found: event not found");
  });
});
