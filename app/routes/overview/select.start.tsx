import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { TimeField } from "~/components/shared/DateTimeField";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFieldset } from "~/components/shared/kern/KernFieldset";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import { classNames, resetClassName } from "~/components/shared/kern/layout";
import { windowKey } from "~/core/domain/availability";
import { formatTime } from "~/core/domain/time/format";
import { effectiveMinDuration } from "~/core/domain/window-review.server";
import { confirmSelectionPath } from "~/lib/web/paths";

import { describeWindow } from "./answers";
import { ChoicePage, HiddenFields } from "./choice-page";
import { reviewPath, reviewSearch } from "./review.schema";
import {
  messages,
  readValues,
  selectionSearch,
  startTimeNames,
  windowSearch,
} from "./select.schema";
import { loadReview } from "./select.server";
import { validateSelection } from "./select.validate.server";

import "./select.css";

type Params = { params: { appointmentId?: string } };

const MINUTE = 60_000;

// "Wählen Sie eine Startzeit aus" for one window of "Zeitfenster überprüfen". The window and the
// filters it was found under come in the search. A window the filters do not leave (any more) sends
// the judge back to the windows.
export async function loader({ request, params }: { request: Request } & Params) {
  const { user, id, facts, availability, query, filters, windows } = await loadReview(
    request,
    params,
  );
  const values = readValues(new URL(request.url).searchParams);
  const window = windows.find((candidate) => windowKey(candidate) === values.slot);
  if (!window) throw redirect(reviewPath(id, reviewSearch(query)));

  // The start leaves the Mindestdauer before the window ends.
  const minDuration = effectiveMinDuration(filters, availability.minDurationMinutes);
  const latest = minDuration ? new Date(window.end.getTime() - minDuration * MINUTE) : window.end;
  const [hour = "", minute = ""] = formatTime(window.start).split(":");
  return {
    user,
    appointment: facts,
    window: describeWindow(window),
    hint: messages.hint(formatTime(window.start), formatTime(latest)),
    // Back from the review, the earlier Startzeit; else the start of the window.
    values: values.hour || values.minute ? values : { ...values, hour, minute },
    hidden: windowSearch(values.slot, query),
    overviewSearch: reviewSearch(query),
  };
}

export async function action({ request, params }: { request: Request } & Params) {
  const form = await request.formData();
  const { id, availability, query, filters, windows } = await loadReview(request, params, form);
  const values = readValues(form);

  const result = validateSelection(
    values,
    windows,
    effectiveMinDuration(filters, availability.minDurationMinutes),
  );
  if (!result.success) {
    // The window is gone: an answer or the filters took it away.
    if (result.errors.slot) return redirect(reviewPath(id, reviewSearch(query)));
    return data({ values, errors: result.errors }, { status: 400 });
  }
  return redirect(confirmSelectionPath(id, selectionSearch(values, query)));
}

export default function StartTime() {
  const {
    user,
    appointment,
    window,
    hint,
    values: saved,
    hidden,
    overviewSearch,
  } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  // What the user just submitted wins over the prefilled start.
  const values = result?.values ?? saved;
  const error = result?.errors.start;

  return (
    <ChoicePage user={user} appointment={appointment} overviewSearch={overviewSearch}>
      <FormStack method="post" noValidate>
        <HiddenFields search={hidden} />
        <KernHeading size="large" level={1}>
          Wählen Sie eine Startzeit aus
        </KernHeading>

        <KernStack gap="xs">
          <KernBody bold className="kern-m-none">
            {window.date}
          </KernBody>
          <KernBody className="kern-m-none">{window.time}</KernBody>
        </KernStack>

        <KernFieldset
          id="startzeit"
          legend="Startzeit"
          className={classNames("overview-select__fieldset", resetClassName)}
          error={error}
        >
          <p className="kern-hint" id="startzeit-hint">
            {hint}
          </p>
          {/* The fieldset carries the legend and the message. */}
          <TimeField
            label="Uhrzeit"
            names={startTimeNames}
            value={values}
            invalid={Boolean(error)}
            describedBy="startzeit-hint"
            grouped={false}
          />
        </KernFieldset>

        <FormActions>
          <KernLinkButton style="secondary" to={reviewPath(appointment.id, overviewSearch)}>
            Abbrechen
          </KernLinkButton>
          <KernButton type="submit" disabled={pending}>
            Weiter
          </KernButton>
        </FormActions>
      </FormStack>
    </ChoicePage>
  );
}
