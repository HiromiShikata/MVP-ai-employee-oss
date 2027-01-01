import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import type { FormFailure } from "../../../shared/domain/types";
import type {
  ChannelOption,
  OrganizationOption,
} from "../../domain/employeeAccount";

export function ChannelTargetForm({
  channels,
  organizations,
  selected,
  pending,
  failure,
  onToggle,
  onOrganizationChange,
  onSave,
}: {
  channels: ChannelOption[];
  organizations: OrganizationOption[];
  selected: Record<string, string>;
  pending: boolean;
  failure: FormFailure | null;
  onToggle: (channelId: string, checked: boolean) => void;
  onOrganizationChange: (channelId: string, organizationId: string) => void;
  onSave: () => void;
}) {
  return (
    <form
      className="grid min-w-0 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <ul className="grid min-w-0 gap-2">
        {channels.map((channel) => {
          const checked = Object.hasOwn(selected, channel.id);
          return (
            <li
              key={channel.id}
              className="grid min-w-0 grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 sm:grid-cols-[auto_1fr_12rem]"
            >
              <input
                type="checkbox"
                aria-label={`#${channel.name}`}
                checked={checked}
                onChange={(event) => onToggle(channel.id, event.target.checked)}
                className="size-4"
              />
              <span className="min-w-0 truncate">#{channel.name}</span>
              <Select
                aria-label={`#${channel.name} の部署`}
                disabled={!checked}
                value={selected[channel.id] ?? ""}
                onChange={(event) =>
                  onOrganizationChange(channel.id, event.target.value)
                }
                className="col-span-2 sm:col-span-1"
              >
                <option value="">部署を選ぶ</option>
                {organizations.map((organization) => (
                  <option key={organization.id} value={organization.id}>
                    {organization.name}
                  </option>
                ))}
              </Select>
            </li>
          );
        })}
      </ul>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          保存
        </Button>
      </div>
      <FormStatus failure={failure} message={null} />
    </form>
  );
}
