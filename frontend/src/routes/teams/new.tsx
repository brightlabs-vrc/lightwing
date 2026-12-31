import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { usePageHead } from '../../hooks/usePageHead'
import { requireAuth } from '../../lib/auth-guard'
import { LosslessWebPUploadButton } from '../../components/LosslessWebPUploadButton'
import { UserSearchCombobox } from '../../components/UserSearchCombobox'
import {
  listAdminTeams,
  listApprovedOrganizations,
  submitOrganizationApplication,
  submitTeamApplication,
} from '../../lib/admin-api'
import type { auth, teammanager } from '../../lib/client'
import {
  PixelAlert,
  PixelBadge,
  PixelButton,
  PixelCard,
  PixelContainer,
  PixelInput,
  PixelSectionHeader,
  PixelStack,
} from '@pxlkit/ui-kit'
import { ManagementLayout } from './-ManagementLayout'
import { PixelSkeletonDetail } from '../../components/LoadingSkeleton'

interface RosterEntry {
  id: string
  name: string
  slug?: string | null
}

export const Route = createFileRoute('/teams/new')({
  beforeLoad: async ({ location }) => {
    await requireAuth(location)
  },
  pendingComponent: () => (
    <ManagementLayout>
      <PixelContainer maxWidth="md" padding="md">
        <PixelSkeletonDetail />
      </PixelContainer>
    </ManagementLayout>
  ),
  component: NewTeamWizardPage,
})

function NewTeamWizardPage() {
  usePageHead({
    title: 'Create Team',
    description: 'Register a new team or organization on UmaKeiba.',
  })

  const { session } = useAuth()

  const [step, setStep] = useState<number>(1)
  const [appType, setAppType] = useState<'ORGANIZATION' | 'TEAM' | 'EXISTING_TEAM' | null>(null)

  // Details
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [logo, setLogo] = useState('')

  // Org fields
  const [discordInvite, setDiscordInvite] = useState('')
  const [vrchatGroupId, setVrchatGroupId] = useState('')
  const [orgRoster, setOrgRoster] = useState<RosterEntry[]>([])
  const [newOrgMemberId, setNewOrgMemberId] = useState('')
  const [newOrgMemberObj, setNewOrgMemberObj] = useState<auth.UserSearchItem | null>(null)

  // Team fields
  const [primaryOrgId, setPrimaryOrgId] = useState('')
  const [secondaryOrgIds, setSecondaryOrgIds] = useState<string[]>([])
  const [approvedOrgs, setApprovedOrgs] = useState<teammanager.LinkedOrganization[]>([])
  const [userTeams, setUserTeams] = useState<teammanager.TeamListItem[]>([])
  const [selectedExistingTeamId, setSelectedExistingTeamId] = useState('')
  const [teamRoster, setTeamRoster] = useState<RosterEntry[]>([])
  const [newTeamMemberId, setNewTeamMemberId] = useState('')
  const [newTeamMemberObj, setNewTeamMemberObj] = useState<auth.UserSearchItem | null>(null)

  const [loadingOrgs, setLoadingOrgs] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submittedSuccess, setSubmittedSuccess] = useState(false)

  const goToStep = (nextStep: number) => {
    setError(null)
    setStep(nextStep)
  }

  const selectAppType = (nextType: 'ORGANIZATION' | 'TEAM' | 'EXISTING_TEAM') => {
    setError(null)
    setAppType(nextType)
    setStep(2)
  }

  // Load approved organizations and existing teams
  useEffect(() => {
    async function fetchOrgsAndTeams() {
      setLoadingOrgs(true)
      try {
        const [orgsRes, teamsRes] = await Promise.all([
          listApprovedOrganizations(),
          listAdminTeams('', 100, 0).catch(() => ({ teams: [], total: 0 })),
        ])
        setApprovedOrgs(orgsRes.organizations || [])
        setUserTeams(teamsRes.teams || [])

        if (teamsRes.teams && teamsRes.teams.length > 0) {
          setSelectedExistingTeamId(teamsRes.teams[0].id)
        }

        // Prefer orgs user administrates
        if (session?.user.teams && session.user.teams.length > 0) {
          const adminOrg = session.user.teams.find((t) => t.role === 'administrator')
          if (adminOrg) {
            setPrimaryOrgId(adminOrg.organizationId)
          } else {
            setPrimaryOrgId(session.user.teams[0].organizationId)
          }
        } else if (orgsRes.organizations && orgsRes.organizations.length > 0) {
          setPrimaryOrgId(orgsRes.organizations[0].id)
        }
      } catch {
        // ignore fallback
      } finally {
        setLoadingOrgs(false)
      }
    }
    void fetchOrgsAndTeams()
  }, [session])

  const token = session?.session.token
  const authHeader = token ? `Bearer ${token}` : ''

  const handleAddOrgRosterMember = () => {
    const userId = newOrgMemberId
    if (!userId) return
    if (userId === session?.user.id) {
      setError('You are automatically included as the primary administrator.')
      return
    }
    if (orgRoster.some((m) => m.id === userId)) {
      setError('User is already in the roster.')
      return
    }
    if (orgRoster.length + 1 >= 3) {
      setError('At most 3 administrators can belong to an organization.')
      return
    }
    setError(null)
    setOrgRoster([
      ...orgRoster,
      {
        id: userId,
        name: newOrgMemberObj?.name || userId,
        slug: newOrgMemberObj?.slug ?? null,
      },
    ])
    setNewOrgMemberId('')
    setNewOrgMemberObj(null)
  }

  const handleRemoveOrgRosterMember = (userId: string) => {
    setOrgRoster(orgRoster.filter((m) => m.id !== userId))
  }

  const handleAddTeamRosterMember = () => {
    const userId = newTeamMemberId
    if (!userId) return
    if (teamRoster.some((m) => m.id === userId)) {
      setError('User is already in the team roster.')
      return
    }
    setError(null)
    setTeamRoster([
      ...teamRoster,
      {
        id: userId,
        name: newTeamMemberObj?.name || userId,
        slug: newTeamMemberObj?.slug ?? null,
      },
    ])
    setNewTeamMemberId('')
    setNewTeamMemberObj(null)
  }

  const handleRemoveTeamRosterMember = (userId: string) => {
    setTeamRoster(teamRoster.filter((m) => m.id !== userId))
  }

  const handleSubmit = async () => {
    setError(null)
    setSubmitting(true)
    try {
      if (appType === 'ORGANIZATION') {
        if (!discordInvite.trim() || !vrchatGroupId.trim()) {
          throw new Error('Discord Invite URL and VRChat Group ID are required.')
        }
        await submitOrganizationApplication(
          {
            name: name.trim(),
            slug: slug.trim() || undefined,
            logo: logo.trim() || undefined,
            discordInvite: discordInvite.trim(),
            vrchatGroupId: vrchatGroupId.trim(),
            initialRoster: orgRoster.map((m) => m.id),
          },
          authHeader,
        )
      } else if (appType === 'EXISTING_TEAM') {
        const selectedTeam = userTeams.find((t) => t.id === selectedExistingTeamId)
        if (!selectedExistingTeamId || !primaryOrgId) {
          throw new Error('Existing Team and Target Organization selections are required.')
        }
        await submitTeamApplication(
          {
            teamId: selectedExistingTeamId,
            name: selectedTeam?.name || 'Existing Team',
            primaryOrganizationId: primaryOrgId,
          },
          authHeader,
        )
      } else {
        if (!primaryOrgId) {
          throw new Error('Primary Organization selection is required.')
        }
        await submitTeamApplication(
          {
            name: name.trim(),
            slug: slug.trim() || undefined,
            logo: logo.trim() || undefined,
            primaryOrganizationId: primaryOrgId,
            secondaryOrganizationIds: secondaryOrgIds,
            initialRoster: teamRoster.map((m) => m.id),
          },
          authHeader,
        )
      }
      setSubmittedSuccess(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Application submission failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const totalSteps =
    appType === 'TEAM' ? 5 : appType === 'EXISTING_TEAM' ? 3 : 4
  const progressPct = Math.min(100, Math.round((step / totalSteps) * 100))

  if (submittedSuccess) {
    return (
      <ManagementLayout>
        <PixelContainer maxWidth="md" padding="md">
          <PixelCard className="text-center py-8 bg-retro-surface border-2 border-retro-border-strong">
            <PixelStack gap={4} align="center">
              <i className="hn hn-check-circle-solid text-4xl text-retro-green" aria-hidden="true" />
              <h2 className="text-xl font-pixel text-retro-text tracking-wide font-bold">
                APPLICATION SUBMITTED!
              </h2>
              <p className="text-sm font-sans text-retro-muted max-w-md">
                Your application for{' '}
                <strong>
                  {appType === 'EXISTING_TEAM'
                    ? userTeams.find((t) => t.id === selectedExistingTeamId)?.name || 'Team'
                    : name}
                </strong>{' '}
                ({appType === 'EXISTING_TEAM' ? 'Existing Team Affiliation' : appType}) has been recorded. Administrators will review your submission shortly.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <PixelButton asChild variant="solid" tone="purple" size="sm">
                  <Link to="/teams">BROWSE TEAMS &amp; ORGS</Link>
                </PixelButton>
                <PixelButton asChild variant="outline" tone="cyan" size="sm">
                  <Link to="/profile">GO TO PROFILE</Link>
                </PixelButton>
              </div>
            </PixelStack>
          </PixelCard>
        </PixelContainer>
      </ManagementLayout>
    )
  }

  return (
    <ManagementLayout>
      <PixelContainer maxWidth="md" padding="md">
        <PixelSectionHeader
          title="APPLICATION WIZARD"
          titleTone="purple"
          size="lg"
          className="mb-4"
        />

        {/* Step Progress Bar */}
        <div className="mb-5">
          <div className="flex items-center justify-between text-xs font-pixel text-retro-muted mb-1.5">
            <span>
              STEP {step} OF {totalSteps}
            </span>
            <span>{progressPct}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={step}
            aria-valuemin={1}
            aria-valuemax={totalSteps}
            aria-label={`Step ${step} of ${totalSteps}`}
            className="w-full h-2.5 rounded bg-retro-bg border-2 border-retro-border overflow-hidden"
          >
            <div
              className="h-full bg-retro-primary transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
          <PixelStack gap={6}>
            {error && <PixelAlert tone="red" message={error} />}

            {/* STEP 1: TYPE SELECTION */}
            {step === 1 && (
              <PixelStack gap={4}>
                <p className="text-sm font-sans text-retro-muted font-semibold">
                  Select the entity type you wish to register:
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <button
                    type="button"
                    onClick={() => selectAppType('ORGANIZATION')}
                    className={`p-4 rounded border-2 cursor-pointer transition-all text-left w-full ${
                      appType === 'ORGANIZATION'
                        ? 'border-retro-primary bg-retro-primary/10'
                        : 'border-retro-border bg-retro-bg hover:border-retro-primary/50'
                    }`}
                  >
                    <PixelStack gap={2}>
                      <i className="hn hn-users-solid text-3xl text-retro-primary" aria-hidden="true" />
                      <h2 className="font-pixel text-sm text-retro-text font-bold">
                        NEW ORGANIZATION
                      </h2>
                      <p className="font-sans text-xs text-retro-muted">
                        Register an overarching esports organization / league group with staff roster.
                      </p>
                    </PixelStack>
                  </button>

                  <button
                    type="button"
                    onClick={() => selectAppType('TEAM')}
                    className={`p-4 rounded border-2 cursor-pointer transition-all text-left w-full ${
                      appType === 'TEAM'
                        ? 'border-retro-primary bg-retro-primary/10'
                        : 'border-retro-border bg-retro-bg hover:border-retro-primary/50'
                    }`}
                  >
                    <PixelStack gap={2}>
                      <i className="hn hn-flag-checkered-solid text-3xl text-retro-cyan" aria-hidden="true" />
                      <h2 className="font-pixel text-sm text-retro-text font-bold">
                        NEW COMPETITIVE TEAM
                      </h2>
                      <p className="font-sans text-xs text-retro-muted">
                        Register a new competitive racing team operating under an approved organization.
                      </p>
                    </PixelStack>
                  </button>

                  <button
                    type="button"
                    onClick={() => selectAppType('EXISTING_TEAM')}
                    className={`p-4 rounded border-2 cursor-pointer transition-all text-left w-full ${
                      appType === 'EXISTING_TEAM'
                        ? 'border-retro-primary bg-retro-primary/10'
                        : 'border-retro-border bg-retro-bg hover:border-retro-primary/50'
                    }`}
                  >
                    <PixelStack gap={2}>
                      <i className="hn hn-trophy-solid text-3xl text-retro-gold" aria-hidden="true" />
                      <h2 className="font-pixel text-sm text-retro-text font-bold">
                        EXISTING TEAM APP
                      </h2>
                      <p className="font-sans text-xs text-retro-muted">
                        Apply for a pre-existing team to join an approved organization.
                      </p>
                    </PixelStack>
                  </button>
                </div>
              </PixelStack>
            )}

            {/* STEP 2: DETAILS OR EXISTING TEAM SELECTION */}
            {step === 2 && (
              <PixelStack gap={4}>
                {appType === 'EXISTING_TEAM' ? (
                  <>
                    <PixelSectionHeader title="EXISTING TEAM APPLICATION" size="sm" />
                    <p className="text-xs font-sans text-retro-muted">
                      Select your pre-existing team and the target organization you wish to join.
                    </p>

                    <PixelStack gap={4}>
                      <div>
                        <label className="block font-pixel text-xs text-retro-text mb-1">
                          SELECT EXISTING TEAM <span className="text-red-500">*</span>
                        </label>
                        {userTeams.length === 0 ? (
                          <p className="text-xs text-retro-muted font-sans">No existing teams found.</p>
                        ) : (
                          <select
                            value={selectedExistingTeamId}
                            onChange={(e) => setSelectedExistingTeamId(e.target.value)}
                            className="w-full px-3 py-2 bg-retro-bg border-2 border-retro-border rounded font-sans text-sm text-retro-text focus:border-retro-primary focus:outline-none"
                          >
                            <option value="">-- Choose Existing Team --</option>
                            {userTeams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name} ({t.slug})
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div>
                        <label className="block font-pixel text-xs text-retro-text mb-1">
                          TARGET ORGANIZATION <span className="text-red-500">*</span>
                        </label>
                        {(() => {
                          const selectedTeam = userTeams.find((t) => t.id === selectedExistingTeamId)
                          const linkedOrgIds = new Set((selectedTeam?.organizations ?? []).map((o) => o.id))
                          const availableOrgs = approvedOrgs.filter((o) => !linkedOrgIds.has(o.id))
                          return (
                            <>
                              <select
                                value={primaryOrgId}
                                onChange={(e) => setPrimaryOrgId(e.target.value)}
                                className="w-full px-3 py-2 bg-retro-bg border-2 border-retro-border rounded font-sans text-sm text-retro-text focus:border-retro-primary focus:outline-none"
                              >
                                <option value="">-- Select Target Organization --</option>
                                {availableOrgs.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    {o.name} ({o.slug})
                                  </option>
                                ))}
                              </select>
                              {selectedTeam?.primaryOrganizationId && (
                                <p className="mt-1.5 text-xs font-sans text-retro-muted">
                                  Submitting this application requests secondary affiliation with the selected organization. Your team&apos;s primary organization will not change.
                                </p>
                              )}
                            </>
                          )
                        })()}
                      </div>
                    </PixelStack>

                    <div className="flex justify-between pt-4 border-t border-retro-border">
                      <PixelButton type="button" variant="ghost" tone="neutral" onClick={() => goToStep(1)}>
                        &lt; BACK
                      </PixelButton>
                      <PixelButton
                        type="button"
                        variant="solid"
                        tone="purple"
                        onClick={() => {
                          if (!selectedExistingTeamId) {
                            setError('Please select an existing team.')
                            return
                          }
                          if (!primaryOrgId) {
                            setError('Please select a target organization.')
                            return
                          }
                          goToStep(3)
                        }}
                      >
                        NEXT &gt;
                      </PixelButton>
                    </div>
                  </>
                ) : (
                  <>
                    <PixelSectionHeader
                      title={appType === 'ORGANIZATION' ? 'ORGANIZATION DETAILS' : 'TEAM DETAILS'}
                      size="sm"
                    />

                    <PixelStack gap={4}>
                      <PixelInput
                        label="NAME *"
                        placeholder={appType === 'ORGANIZATION' ? 'e.g. Apex Esports Global' : 'e.g. Apex Racing Syndicate'}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />

                      <PixelInput
                        label="CUSTOM SLUG (OPTIONAL)"
                        placeholder="e.g. apex-esports"
                        value={slug}
                        onChange={(e) => setSlug(e.target.value)}
                      />

                      <div className="space-y-2">
                        <PixelInput
                          label="LOGO IMAGE URL (OPTIONAL)"
                          placeholder="https://example.com/logo.png"
                          value={logo}
                          onChange={(e) => setLogo(e.target.value)}
                        />
                        <LosslessWebPUploadButton
                          purpose="logo"
                          onUploaded={(url) => setLogo(url)}
                        />
                      </div>

                      {appType === 'ORGANIZATION' && (
                        <>
                          <PixelInput
                            label="DISCORD INVITE URL *"
                            placeholder="https://discord.gg/yourserver"
                            value={discordInvite}
                            onChange={(e) => setDiscordInvite(e.target.value)}
                          />

                          <PixelInput
                            label="VRCHAT GROUP ID *"
                            placeholder="e.g. grp_12345"
                            value={vrchatGroupId}
                            onChange={(e) => setVrchatGroupId(e.target.value)}
                          />
                        </>
                      )}
                    </PixelStack>

                    <div className="flex justify-between pt-4 border-t border-retro-border">
                      <PixelButton type="button" variant="ghost" tone="neutral" onClick={() => goToStep(1)}>
                        &lt; BACK
                      </PixelButton>
                      <PixelButton
                        type="button"
                        variant="solid"
                        tone="purple"
                        onClick={() => {
                          if (!name.trim()) {
                            setError('Name is required.')
                            return
                          }
                          if (appType === 'ORGANIZATION' && (!discordInvite.trim() || !vrchatGroupId.trim())) {
                            setError('Discord Invite and VRChat Group ID are required.')
                            return
                          }
                          goToStep(3)
                        }}
                      >
                        NEXT &gt;
                      </PixelButton>
                    </div>
                  </>
                )}
              </PixelStack>
            )}

            {/* STEP 3 (ORGANIZATION): STAFF ROSTER */}
            {step === 3 && appType === 'ORGANIZATION' && (
              <PixelStack gap={4}>
                <PixelSectionHeader title="PRELIMINARY STAFF ROSTER" size="sm" />
                <p className="text-xs font-sans text-retro-muted">
                  You are automatically set as the primary administrator. You may add up to 2 additional staff administrators (cap of 3 total).
                </p>

                <div>
                  <label className="block font-pixel text-xs text-retro-text mb-1">
                    ADD STAFF ADMINISTRATOR
                  </label>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <UserSearchCombobox
                        variant="pixel"
                        value={newOrgMemberId}
                        onChange={(id, user) => {
                          setNewOrgMemberId(id)
                          setNewOrgMemberObj(user)
                        }}
                      />
                    </div>
                    <PixelButton
                      type="button"
                      variant="soft"
                      tone="purple"
                      disabled={!newOrgMemberId}
                      onClick={handleAddOrgRosterMember}
                    >
                      ADD
                    </PixelButton>
                  </div>
                </div>

                <div>
                  <h3 className="font-pixel text-xs text-retro-text mb-2">CURRENT STAFF ROSTER:</h3>
                  <div className="flex flex-col gap-2">
                    <div className="flex justify-between items-center p-2 rounded bg-retro-bg border border-retro-border">
                      <span className="font-sans text-sm text-retro-text">
                        {session?.user.vrchatUsername ?? session?.user.name} <strong>(Creator / Admin)</strong>
                      </span>
                      <PixelBadge tone="green">PRIMARY ADMIN</PixelBadge>
                    </div>
                    {orgRoster.map((member) => (
                      <div key={member.id} className="flex justify-between items-center p-2 rounded bg-retro-bg border border-retro-border">
                        <span className="font-sans text-sm text-retro-text">
                          <strong>{member.name}</strong>
                          {member.slug ? <span className="text-retro-muted ml-1">(@{member.slug})</span> : null}
                        </span>
                        <PixelButton
                          type="button"
                          variant="ghost"
                          tone="red"
                          size="sm"
                          onClick={() => handleRemoveOrgRosterMember(member.id)}
                        >
                          REMOVE
                        </PixelButton>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-between pt-4 border-t border-retro-border">
                  <PixelButton type="button" variant="ghost" tone="neutral" onClick={() => goToStep(2)}>
                    &lt; BACK
                  </PixelButton>
                  <PixelButton type="button" variant="solid" tone="purple" onClick={() => goToStep(4)}>
                    REVIEW &amp; SUBMIT &gt;
                  </PixelButton>
                </div>
              </PixelStack>
            )}

            {/* STEP 3 (TEAM): ORGANIZATIONS */}
            {step === 3 && appType === 'TEAM' && (
              <PixelStack gap={4}>
                <PixelSectionHeader title="ORGANIZATION AFFILIATION" size="sm" />

                <PixelStack gap={4}>
                  <div>
                    <label className="block font-pixel text-xs text-retro-text mb-1">
                      PRIMARY ORGANIZATION <span className="text-red-500">*</span>
                    </label>
                    {loadingOrgs ? (
                      <p className="text-xs font-sans text-retro-muted">Loading approved organizations...</p>
                    ) : (
                      <select
                        value={primaryOrgId}
                        onChange={(e) => setPrimaryOrgId(e.target.value)}
                        className="w-full px-3 py-2 bg-retro-bg border-2 border-retro-border rounded font-sans text-sm text-retro-text focus:border-retro-primary focus:outline-none"
                      >
                        <option value="">-- Select Primary Organization --</option>
                        {approvedOrgs.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name} ({o.slug})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block font-pixel text-xs text-retro-text mb-1">
                      SECONDARY ORGANIZATIONS (&quot;ALSO OPERATES IN...&quot;)
                    </label>
                    <PixelStack gap={2}>
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            setSecondaryOrgIds([...secondaryOrgIds, e.target.value])
                          }
                        }}
                        className="w-full px-3 py-2 bg-retro-bg border-2 border-retro-border rounded font-sans text-sm text-retro-text focus:border-retro-primary focus:outline-none"
                      >
                        <option value="">-- Add Secondary Organization --</option>
                        {approvedOrgs
                          .filter((o) => o.id !== primaryOrgId && !secondaryOrgIds.includes(o.id))
                          .map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name} ({o.slug})
                            </option>
                          ))}
                      </select>

                      {secondaryOrgIds.length > 0 && (
                        <div className="flex flex-col gap-2">
                          {secondaryOrgIds.map((secId) => {
                            const org = approvedOrgs.find((o) => o.id === secId)
                            return (
                              <div
                                key={secId}
                                className="flex justify-between items-center p-2 rounded bg-retro-bg border border-retro-border"
                              >
                                <span className="font-sans text-sm text-retro-text font-bold">
                                  {org ? `${org.name} (${org.slug})` : secId}
                                </span>
                                <PixelButton
                                  type="button"
                                  variant="ghost"
                                  tone="red"
                                  size="sm"
                                  onClick={() => setSecondaryOrgIds(secondaryOrgIds.filter((id) => id !== secId))}
                                >
                                  REMOVE
                                </PixelButton>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </PixelStack>
                  </div>
                </PixelStack>

                <div className="flex justify-between pt-4 border-t border-retro-border">
                  <PixelButton type="button" variant="ghost" tone="neutral" onClick={() => goToStep(2)}>
                    &lt; BACK
                  </PixelButton>
                  <PixelButton
                    type="button"
                    variant="solid"
                    tone="purple"
                    onClick={() => {
                      if (!primaryOrgId) {
                        setError('Primary Organization selection is required.')
                        return
                      }
                      goToStep(4)
                    }}
                  >
                    NEXT &gt;
                  </PixelButton>
                </div>
              </PixelStack>
            )}

            {/* STEP 4 (TEAM): ROSTER */}
            {step === 4 && appType === 'TEAM' && (
              <PixelStack gap={4}>
                <PixelSectionHeader title="PRELIMINARY TEAM ROSTER" size="sm" />

                <div>
                  <label className="block font-pixel text-xs text-retro-text mb-1">
                    ADD TEAM COMPETITOR
                  </label>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <UserSearchCombobox
                        variant="pixel"
                        value={newTeamMemberId}
                        onChange={(id, user) => {
                          setNewTeamMemberId(id)
                          setNewTeamMemberObj(user)
                        }}
                      />
                    </div>
                    <PixelButton
                      type="button"
                      variant="soft"
                      tone="purple"
                      disabled={!newTeamMemberId}
                      onClick={handleAddTeamRosterMember}
                    >
                      ADD
                    </PixelButton>
                  </div>
                </div>

                <div>
                  <h3 className="font-pixel text-xs text-retro-text mb-2">TEAM MEMBERS:</h3>
                  {teamRoster.length === 0 ? (
                    <p className="text-xs font-sans text-retro-muted">No initial team members added yet.</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {teamRoster.map((member) => (
                        <div key={member.id} className="flex justify-between items-center p-2 rounded bg-retro-bg border border-retro-border">
                          <span className="font-sans text-sm text-retro-text">
                            <strong>{member.name}</strong>
                            {member.slug ? <span className="text-retro-muted ml-1">(@{member.slug})</span> : null}
                          </span>
                          <PixelButton
                            type="button"
                            variant="ghost"
                            tone="red"
                            size="sm"
                            onClick={() => handleRemoveTeamRosterMember(member.id)}
                          >
                            REMOVE
                          </PixelButton>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-between pt-4 border-t border-retro-border">
                  <PixelButton type="button" variant="ghost" tone="neutral" onClick={() => goToStep(3)}>
                    &lt; BACK
                  </PixelButton>
                  <PixelButton type="button" variant="solid" tone="purple" onClick={() => goToStep(5)}>
                    REVIEW &amp; SUBMIT &gt;
                  </PixelButton>
                </div>
              </PixelStack>
            )}

            {/* REVIEW & SUBMIT STEP */}
            {((step === 4 && appType === 'ORGANIZATION') ||
              (step === 5 && appType === 'TEAM') ||
              (step === 3 && appType === 'EXISTING_TEAM')) && (
              <PixelStack gap={4}>
                <PixelSectionHeader title="REVIEW YOUR APPLICATION" size="sm" />

                <div className="p-4 rounded bg-retro-bg border-2 border-retro-border text-sm font-sans text-retro-text space-y-2">
                  <p>
                    <strong>TYPE:</strong>{' '}
                    {appType === 'EXISTING_TEAM' ? 'EXISTING TEAM APPLICATION' : appType}
                  </p>

                  {appType === 'EXISTING_TEAM' ? (
                    <>
                      <p>
                        <strong>TEAM:</strong>{' '}
                        {userTeams.find((t) => t.id === selectedExistingTeamId)?.name || selectedExistingTeamId}
                        {userTeams.find((t) => t.id === selectedExistingTeamId)?.slug && (
                          <span> (@{userTeams.find((t) => t.id === selectedExistingTeamId)?.slug})</span>
                        )}
                      </p>
                      <p>
                        <strong>TARGET ORGANIZATION:</strong>{' '}
                        {approvedOrgs.find((o) => o.id === primaryOrgId)?.name || primaryOrgId}
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        <strong>NAME:</strong> {name}
                      </p>
                      {slug && (
                        <p>
                          <strong>SLUG:</strong> {slug}
                        </p>
                      )}

                      {appType === 'ORGANIZATION' && (
                        <>
                          <p>
                            <strong>DISCORD INVITE:</strong> {discordInvite}
                          </p>
                          <p>
                            <strong>VRCHAT GROUP ID:</strong> {vrchatGroupId}
                          </p>
                          {orgRoster.length > 0 && (
                            <p>
                              <strong>ADDITIONAL STAFF:</strong>{' '}
                              {orgRoster
                                .map((m) => (m.slug ? `${m.name} (@${m.slug})` : m.name))
                                .join(', ')}
                            </p>
                          )}
                        </>
                      )}

                      {appType === 'TEAM' && (
                        <>
                          <p>
                            <strong>PRIMARY ORGANIZATION:</strong>{' '}
                            {approvedOrgs.find((o) => o.id === primaryOrgId)?.name || primaryOrgId}
                          </p>
                          {secondaryOrgIds.length > 0 && (
                            <p>
                              <strong>SECONDARY ORGANIZATIONS:</strong>{' '}
                              {secondaryOrgIds
                                .map((secId) => approvedOrgs.find((o) => o.id === secId)?.name || secId)
                                .join(', ')}
                            </p>
                          )}
                          {teamRoster.length > 0 && (
                            <p>
                              <strong>INITIAL ROSTER:</strong>{' '}
                              {teamRoster
                                .map((m) => (m.slug ? `${m.name} (@${m.slug})` : m.name))
                                .join(', ')}
                            </p>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>

                <div className="flex justify-between pt-4 border-t border-retro-border">
                  <PixelButton
                    type="button"
                    variant="ghost"
                    tone="neutral"
                    disabled={submitting}
                    onClick={() => goToStep(step - 1)}
                  >
                    &lt; BACK
                  </PixelButton>
                  <PixelButton
                    type="button"
                    variant="solid"
                    tone="purple"
                    loading={submitting}
                    disabled={submitting}
                    onClick={() => void handleSubmit()}
                  >
                    {submitting ? 'SUBMITTING...' : 'CONFIRM & SUBMIT APPLICATION'}
                  </PixelButton>
                </div>
              </PixelStack>
            )}
          </PixelStack>
        </PixelCard>
      </PixelContainer>
    </ManagementLayout>
  )
}
